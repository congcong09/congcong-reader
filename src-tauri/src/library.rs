use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use base64::Engine;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

const DB_FILE: &str = "library.db";
const LIBRARY_DIR: &str = "library";
const COVERS_DIR: &str = "covers";
const BOOK_COLUMNS: &str = "id, format, title, author, file_path, cover_path, imported_at, last_read_at, progress";

#[derive(Debug, thiserror::Error)]
pub enum LibraryError {
    #[error("book not found: {0}")]
    NotFound(String),
    #[error("database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
    #[error("invalid cover image: {0}")]
    InvalidCover(String),
    #[error("invalid text file: {0}")]
    InvalidText(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BookFormat {
    Epub,
    Pdf,
    Txt,
}

impl BookFormat {
    fn as_str(self) -> &'static str {
        match self {
            BookFormat::Epub => "epub",
            BookFormat::Pdf => "pdf",
            BookFormat::Txt => "txt",
        }
    }

    fn from_extension(ext: &str) -> Option<Self> {
        match ext.to_ascii_lowercase().as_str() {
            "epub" => Some(BookFormat::Epub),
            "pdf" => Some(BookFormat::Pdf),
            "txt" => Some(BookFormat::Txt),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Book {
    pub id: String,
    pub format: String,
    pub title: String,
    pub author: Option<String>,
    pub cover_data_url: Option<String>,
    pub imported_at: i64,
    pub last_read_at: Option<i64>,
    pub progress: Option<String>,
    pub file_path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RejectReason {
    UnsupportedFormat,
    InvalidEpub,
    DrmProtected,
    InvalidPdf,
    EncryptedPdf,
    InvalidTxt,
    ReadFailed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ImportOutcome {
    Imported { book: Book },
    Duplicate { book: Book },
    Rejected {
        file_name: String,
        reason: RejectReason,
        detail: Option<String>,
    },
}

#[derive(Debug, Clone)]
struct BookRow {
    id: String,
    format: String,
    title: String,
    author: Option<String>,
    file_path: String,
    cover_path: Option<String>,
    imported_at: i64,
    last_read_at: Option<i64>,
    progress: Option<String>,
}

pub struct LibraryStore {
    data_dir: PathBuf,
    conn: Mutex<Connection>,
}

impl LibraryStore {
    pub fn open(data_dir: &Path) -> Result<Self, LibraryError> {
        fs::create_dir_all(data_dir.join(LIBRARY_DIR))?;
        fs::create_dir_all(data_dir.join(COVERS_DIR))?;
        let mut conn = Connection::open(data_dir.join(DB_FILE))?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS books (
                id TEXT PRIMARY KEY,
                hash TEXT NOT NULL UNIQUE,
                format TEXT NOT NULL CHECK(format IN ('epub', 'pdf', 'txt')),
                title TEXT NOT NULL,
                author TEXT,
                file_path TEXT NOT NULL,
                cover_path TEXT,
                imported_at INTEGER NOT NULL,
                last_read_at INTEGER,
                progress TEXT
            );",
        )?;
        let table_sql: String = conn.query_row(
            "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'books'",
            [],
            |row| row.get(0),
        )?;
        if !table_sql.contains("'txt'") {
            let tx = conn.transaction()?;
            tx.execute_batch(
                "ALTER TABLE books RENAME TO books_legacy;
                 CREATE TABLE books (
                    id TEXT PRIMARY KEY,
                    hash TEXT NOT NULL UNIQUE,
                    format TEXT NOT NULL CHECK(format IN ('epub', 'pdf', 'txt')),
                    title TEXT NOT NULL,
                    author TEXT,
                    file_path TEXT NOT NULL,
                    cover_path TEXT,
                    imported_at INTEGER NOT NULL,
                    last_read_at INTEGER,
                    progress TEXT
                 );
                 INSERT INTO books
                    (id, hash, format, title, author, file_path, cover_path, imported_at, last_read_at, progress)
                 SELECT id, hash, format, title, author, file_path, cover_path, imported_at, last_read_at, progress
                 FROM books_legacy;
                 DROP TABLE books_legacy;",
            )?;
            tx.commit()?;
        }
        Ok(Self {
            data_dir: data_dir.to_path_buf(),
            conn: Mutex::new(conn),
        })
    }

    pub fn import_file(&self, source: &Path) -> Result<ImportOutcome, LibraryError> {
        let file_name = source
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("unknown")
            .to_string();

        let format = match source
            .extension()
            .and_then(|ext| ext.to_str())
            .and_then(BookFormat::from_extension)
        {
            Some(format) => format,
            None => return Ok(rejected(&file_name, RejectReason::UnsupportedFormat)),
        };

        let bytes = fs::read(source)?;
        let hash = sha256_hex(&bytes);

        if let Some(existing) = self.find_by_hash(&hash)? {
            return Ok(ImportOutcome::Duplicate {
                book: self.book_from_row(existing),
            });
        }

        if let Err(reason) = validate_content(&bytes, format) {
            return Ok(rejected(&file_name, reason));
        }

        let id = Uuid::new_v4().to_string();
        let relative_path = format!("{}/{}.{}", LIBRARY_DIR, id, format.as_str());
        let absolute_path = self.data_dir.join(&relative_path);
        fs::write(&absolute_path, &bytes)?;

        let title = source
            .file_stem()
            .and_then(|stem| stem.to_str())
            .filter(|stem| !stem.trim().is_empty())
            .unwrap_or("未命名")
            .to_string();
        let imported_at = now_millis();

        self.conn.lock().unwrap().execute(
            "INSERT INTO books
                (id, hash, format, title, author, file_path, cover_path, imported_at, last_read_at, progress)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5, NULL, ?6, NULL, NULL)",
            params![id, hash, format.as_str(), title, relative_path, imported_at],
        )?;

        let row = BookRow {
            id,
            format: format.as_str().to_string(),
            title,
            author: None,
            file_path: relative_path,
            cover_path: None,
            imported_at,
            last_read_at: None,
            progress: None,
        };
        Ok(ImportOutcome::Imported {
            book: self.book_from_row(row),
        })
    }

    pub fn list_books(&self) -> Result<Vec<Book>, LibraryError> {
        let rows = {
            let conn = self.conn.lock().unwrap();
            let sql = format!(
                "SELECT {} FROM books
                 ORDER BY (last_read_at IS NULL) ASC, last_read_at DESC, imported_at DESC, title ASC",
                BOOK_COLUMNS
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt
                .query_map([], map_row)?
                .collect::<Result<Vec<_>, _>>()?;
            rows
        };
        Ok(rows.into_iter().map(|row| self.book_from_row(row)).collect())
    }

    pub fn remove_book(&self, id: &str) -> Result<(), LibraryError> {
        let row = self.find_by_id(id)?;
        if let Some(row) = row {
            if let Err(error) = fs::remove_file(self.data_dir.join(&row.file_path)) {
                eprintln!("删除书籍文件失败：{error}");
            }
            if let Some(cover_path) = &row.cover_path {
                if let Err(error) = fs::remove_file(self.data_dir.join(cover_path)) {
                    eprintln!("删除封面文件失败：{error}");
                }
            }
            self.conn
                .lock()
                .unwrap()
                .execute("DELETE FROM books WHERE id = ?1", params![id])?;
        }
        Ok(())
    }

    pub fn save_progress(&self, id: &str, progress: Option<&str>) -> Result<(), LibraryError> {
        let changed = self.conn.lock().unwrap().execute(
            "UPDATE books SET progress = ?1, last_read_at = ?2 WHERE id = ?3",
            params![progress, now_millis(), id],
        )?;
        if changed == 0 {
            return Err(LibraryError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn update_metadata(
        &self,
        id: &str,
        title: Option<&str>,
        author: Option<&str>,
        cover_data_url: Option<&str>,
    ) -> Result<Book, LibraryError> {
        let row = self
            .find_by_id(id)?
            .ok_or_else(|| LibraryError::NotFound(id.to_string()))?;

        let new_title = title
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| row.title.clone());
        let new_author = author
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string)
            .or(row.author.clone());
        let new_cover = match cover_data_url {
            Some(data_url) => {
                let (bytes, extension) = decode_data_url(data_url)?;
                let relative = format!("{}/{}.{}", COVERS_DIR, id, extension);
                fs::write(self.data_dir.join(&relative), &bytes)?;
                Some(relative)
            }
            None => row.cover_path.clone(),
        };

        self.conn.lock().unwrap().execute(
            "UPDATE books SET title = ?1, author = ?2, cover_path = ?3 WHERE id = ?4",
            params![new_title, new_author, new_cover, id],
        )?;

        let updated = BookRow {
            title: new_title,
            author: new_author,
            cover_path: new_cover,
            ..row
        };
        Ok(self.book_from_row(updated))
    }

    fn book_file(&self, id: &str) -> Result<PathBuf, LibraryError> {
        let row = self
            .find_by_id(id)?
            .ok_or_else(|| LibraryError::NotFound(id.to_string()))?;
        Ok(self.data_dir.join(row.file_path))
    }

    pub fn read_book_file(&self, id: &str) -> Result<Vec<u8>, LibraryError> {
        let path = self.book_file(id)?;
        Ok(fs::read(path)?)
    }

    pub fn read_book_text(&self, id: &str) -> Result<String, LibraryError> {
        let bytes = self.read_book_file(id)?;
        decode_txt(&bytes).map_err(|_| LibraryError::InvalidText("无法解码文本文件".into()))
    }

    fn find_by_hash(&self, hash: &str) -> Result<Option<BookRow>, LibraryError> {
        let conn = self.conn.lock().unwrap();
        let sql = format!("SELECT {} FROM books WHERE hash = ?1", BOOK_COLUMNS);
        let row = conn
            .query_row(&sql, params![hash], map_row)
            .optional()?;
        Ok(row)
    }

    fn find_by_id(&self, id: &str) -> Result<Option<BookRow>, LibraryError> {
        let conn = self.conn.lock().unwrap();
        let sql = format!("SELECT {} FROM books WHERE id = ?1", BOOK_COLUMNS);
        let row = conn
            .query_row(&sql, params![id], map_row)
            .optional()?;
        Ok(row)
    }

    fn book_from_row(&self, row: BookRow) -> Book {
        let cover_data_url = row.cover_path.as_ref().and_then(|relative| {
            let path = self.data_dir.join(relative);
            let bytes = fs::read(path).ok()?;
            let mime = match Path::new(relative)
                .extension()
                .and_then(|ext| ext.to_str())
                .unwrap_or("jpg")
            {
                "png" => "image/png",
                "webp" => "image/webp",
                "gif" => "image/gif",
                _ => "image/jpeg",
            };
            Some(format!(
                "data:{};base64,{}",
                mime,
                base64::engine::general_purpose::STANDARD.encode(bytes)
            ))
        });
        Book {
            id: row.id,
            format: row.format,
            title: row.title,
            author: row.author,
            cover_data_url,
            imported_at: row.imported_at,
            last_read_at: row.last_read_at,
            progress: row.progress,
            file_path: self.data_dir.join(row.file_path).to_string_lossy().into_owned(),
        }
    }
}

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<BookRow> {
    Ok(BookRow {
        id: row.get(0)?,
        format: row.get(1)?,
        title: row.get(2)?,
        author: row.get(3)?,
        file_path: row.get(4)?,
        cover_path: row.get(5)?,
        imported_at: row.get(6)?,
        last_read_at: row.get(7)?,
        progress: row.get(8)?,
    })
}

fn rejected(file_name: &str, reason: RejectReason) -> ImportOutcome {
    ImportOutcome::Rejected {
        file_name: file_name.to_string(),
        reason,
        detail: None,
    }
}

fn validate_content(bytes: &[u8], format: BookFormat) -> Result<(), RejectReason> {
    match format {
        BookFormat::Epub => validate_epub(bytes),
        BookFormat::Pdf => validate_pdf(bytes),
        BookFormat::Txt => validate_txt(bytes),
    }
}

fn validate_epub(bytes: &[u8]) -> Result<(), RejectReason> {
    let cursor = std::io::Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(cursor).map_err(|_| RejectReason::InvalidEpub)?;
    let mut container = String::new();
    archive
        .by_name("META-INF/container.xml")
        .map_err(|_| RejectReason::InvalidEpub)?
        .read_to_string(&mut container)
        .map_err(|_| RejectReason::InvalidEpub)?;
    let rootfile = container
        .split("full-path=\"")
        .nth(1)
        .and_then(|rest| rest.split('"').next())
        .filter(|path| !path.is_empty())
        .ok_or(RejectReason::InvalidEpub)?;
    if archive.by_name(rootfile).is_err() {
        return Err(RejectReason::InvalidEpub);
    }
    if archive.by_name("META-INF/rights.xml").is_ok() {
        return Err(RejectReason::DrmProtected);
    }
    if let Ok(mut encryption) = archive.by_name("META-INF/encryption.xml") {
        let mut xml = String::new();
        encryption
            .read_to_string(&mut xml)
            .map_err(|_| RejectReason::InvalidEpub)?;
        let lower = xml.to_ascii_lowercase();
        if lower.contains("xmlenc#aes") || lower.contains("aes128") || lower.contains("aes256") {
            return Err(RejectReason::DrmProtected);
        }
    }
    Ok(())
}

fn validate_txt(bytes: &[u8]) -> Result<(), RejectReason> {
    decode_txt(bytes).map(|_| ())
}

fn decode_txt(bytes: &[u8]) -> Result<String, RejectReason> {
    if bytes.is_empty() {
        return Err(RejectReason::InvalidTxt);
    }
    let (encoding, payload) = if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        (encoding_rs::UTF_8, rest)
    } else if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        (encoding_rs::UTF_16LE, rest)
    } else if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        (encoding_rs::UTF_16BE, rest)
    } else if std::str::from_utf8(bytes).is_ok() {
        (encoding_rs::UTF_8, bytes)
    } else {
        (encoding_rs::GB18030, bytes)
    };
    let (decoded, had_errors) = encoding.decode_without_bom_handling(payload);
    if had_errors {
        return Err(RejectReason::InvalidTxt);
    }
    let text = decoded
        .into_owned()
        .replace("\r\n", "\n")
        .replace('\r', "\n");
    if !is_plausible_text(&text) {
        return Err(RejectReason::InvalidTxt);
    }
    Ok(text)
}

fn is_plausible_text(text: &str) -> bool {
    if text.trim().is_empty() {
        return false;
    }
    let mut total = 0usize;
    let mut controls = 0usize;
    for ch in text.chars() {
        total += 1;
        if ch == '\0' {
            return false;
        }
        if (ch < ' ' && ch != '\n' && ch != '\r' && ch != '\t' && ch != '\u{0C}') || ch == '\u{7F}' {
            controls += 1;
        }
    }
    total > 0 && controls * 100 <= total * 2
}

fn validate_pdf(bytes: &[u8]) -> Result<(), RejectReason> {
    if !bytes.starts_with(b"%PDF-") {
        return Err(RejectReason::InvalidPdf);
    }
    let tail_start = bytes.len().saturating_sub(2048);
    if !bytes[tail_start..].windows(5).any(|window| window == b"%%EOF") {
        return Err(RejectReason::InvalidPdf);
    }
    if bytes.windows(8).any(|window| window == b"/Encrypt") {
        return Err(RejectReason::EncryptedPdf);
    }
    Ok(())
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

fn decode_data_url(data_url: &str) -> Result<(Vec<u8>, &'static str), LibraryError> {
    let (header, payload) = data_url
        .split_once(',')
        .ok_or_else(|| LibraryError::InvalidCover("missing data URL comma".into()))?;
    if !header.starts_with("data:image/") || !header.contains(";base64") {
        return Err(LibraryError::InvalidCover(
            "expected base64 image data URL".into(),
        ));
    }
    let mime = header
        .trim_start_matches("data:")
        .split(';')
        .next()
        .unwrap_or("image/jpeg");
    let extension = match mime {
        "image/png" => "png",
        "image/webp" => "webp",
        "image/gif" => "gif",
        _ => "jpg",
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|error| LibraryError::InvalidCover(error.to_string()))?;
    Ok((bytes, extension))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use std::io::Write;
    use tempfile::TempDir;

    const OPF_XML: &str = r#"<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Sample</dc:title></metadata>
  <manifest/><spine/>
</package>"#;

    const CONTAINER_XML: &str = r#"<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"#;

    fn make_epub(path: &Path, extra_files: &[(&str, &str)]) {
        let file = File::create(path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        zip.start_file("mimetype", options).unwrap();
        zip.write_all(b"application/epub+zip").unwrap();
        zip.start_file("META-INF/container.xml", options).unwrap();
        zip.write_all(CONTAINER_XML.as_bytes()).unwrap();
        zip.start_file("OEBPS/content.opf", options).unwrap();
        zip.write_all(OPF_XML.as_bytes()).unwrap();
        for (name, content) in extra_files {
            zip.start_file(*name, options).unwrap();
            zip.write_all(content.as_bytes()).unwrap();
        }
        zip.finish().unwrap();
    }

    fn make_source(dir: &TempDir, name: &str, writer: impl FnOnce(&Path)) -> PathBuf {
        let path = dir.path().join(name);
        writer(&path);
        path
    }

    fn imported_book(outcome: ImportOutcome) -> Book {
        match outcome {
            ImportOutcome::Imported { book } => book,
            other => panic!("expected imported, got {other:?}"),
        }
    }

    fn store() -> (TempDir, LibraryStore) {
        let dir = tempfile::tempdir().unwrap();
        let store = LibraryStore::open(&dir.path().join("data")).unwrap();
        (dir, store)
    }

    #[test]
    fn import_epub_adds_book_to_library() {
        let (dir, store) = store();
        let source = make_source(&dir, "sample.epub", |path| make_epub(path, &[]));

        let book = imported_book(store.import_file(&source).unwrap());

        assert_eq!(book.format, "epub");
        assert_eq!(book.title, "sample");
        assert!(Path::new(&book.file_path).exists());
        let books = store.list_books().unwrap();
        assert_eq!(books.len(), 1);
        assert_eq!(books[0].id, book.id);
    }

    #[test]
    fn duplicate_import_returns_existing_book() {
        let (dir, store) = store();
        let source = make_source(&dir, "sample.epub", |path| make_epub(path, &[]));
        let first = imported_book(store.import_file(&source).unwrap());

        let second = store.import_file(&source).unwrap();

        match second {
            ImportOutcome::Duplicate { book } => assert_eq!(book.id, first.id),
            other => panic!("expected duplicate, got {other:?}"),
        }
        assert_eq!(store.list_books().unwrap().len(), 1);
    }

    #[test]
    fn imported_copy_survives_source_removal() {
        let (dir, store) = store();
        let source = make_source(&dir, "sample.epub", |path| make_epub(path, &[]));
        let book = imported_book(store.import_file(&source).unwrap());

        fs::remove_file(&source).unwrap();

        assert!(Path::new(&book.file_path).exists());
    }

    #[test]
    fn unsupported_extension_is_rejected() {
        let (dir, store) = store();
        let source = make_source(&dir, "notes.mobi", |path| fs::write(path, "hello").unwrap());

        let outcome = store.import_file(&source).unwrap();

        match outcome {
            ImportOutcome::Rejected { file_name, reason, .. } => {
                assert_eq!(file_name, "notes.mobi");
                assert_eq!(reason, RejectReason::UnsupportedFormat);
            }
            other => panic!("expected rejected, got {other:?}"),
        }
        assert!(store.list_books().unwrap().is_empty());
    }

    #[test]
    fn corrupt_epub_is_rejected() {
        let (dir, store) = store();
        let source = make_source(&dir, "broken.epub", |path| {
            fs::write(path, "not a zip file").unwrap()
        });

        let outcome = store.import_file(&source).unwrap();

        match outcome {
            ImportOutcome::Rejected { reason, .. } => {
                assert_eq!(reason, RejectReason::InvalidEpub)
            }
            other => panic!("expected rejected, got {other:?}"),
        }
        assert!(store.list_books().unwrap().is_empty());
    }

    #[test]
    fn drm_epub_is_rejected() {
        let (dir, store) = store();
        let source = make_source(&dir, "locked.epub", |path| {
            make_epub(path, &[("META-INF/rights.xml", "<rights/>")])
        });

        let outcome = store.import_file(&source).unwrap();

        match outcome {
            ImportOutcome::Rejected { reason, .. } => {
                assert_eq!(reason, RejectReason::DrmProtected)
            }
            other => panic!("expected rejected, got {other:?}"),
        }
    }

    #[test]
    fn invalid_pdf_is_rejected_and_header_pdf_is_imported() {
        let (dir, store) = store();
        let bad = make_source(&dir, "bad.pdf", |path| fs::write(path, "junk").unwrap());
        let good = make_source(&dir, "good.pdf", |path| {
            fs::write(
                path,
                b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n",
            )
            .unwrap()
        });

        assert!(matches!(
            store.import_file(&bad).unwrap(),
            ImportOutcome::Rejected { reason: RejectReason::InvalidPdf, .. }
        ));
        let book = imported_book(store.import_file(&good).unwrap());
        assert_eq!(book.format, "pdf");
        assert_eq!(book.title, "good");
    }

    #[test]
    fn truncated_or_encrypted_pdf_is_rejected() {
        let (dir, store) = store();
        let truncated = make_source(&dir, "truncated.pdf", |path| {
            fs::write(path, b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n").unwrap()
        });
        let encrypted = make_source(&dir, "encrypted.pdf", |path| {
            fs::write(
                path,
                b"%PDF-1.7\ntrailer\n<< /Encrypt 5 0 R >>\n%%EOF\n",
            )
            .unwrap()
        });

        assert!(matches!(
            store.import_file(&truncated).unwrap(),
            ImportOutcome::Rejected { reason: RejectReason::InvalidPdf, .. }
        ));
        assert!(matches!(
            store.import_file(&encrypted).unwrap(),
            ImportOutcome::Rejected { reason: RejectReason::EncryptedPdf, .. }
        ));
    }

    #[test]
    fn epub_missing_opf_is_rejected() {
        let (dir, store) = store();
        let source = make_source(&dir, "missing-opf.epub", |path| {
            let file = File::create(path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let options = zip::write::SimpleFileOptions::default();
            zip.start_file("META-INF/container.xml", options).unwrap();
            zip.write_all(CONTAINER_XML.as_bytes()).unwrap();
            zip.finish().unwrap();
        });

        assert!(matches!(
            store.import_file(&source).unwrap(),
            ImportOutcome::Rejected { reason: RejectReason::InvalidEpub, .. }
        ));
    }

    #[test]
    fn import_txt_reads_utf8_utf16_and_gbk() {
        let (dir, store) = store();
        let utf8 = make_source(&dir, "小说.txt", |path| {
            fs::write(path, "第一章\r\n你好，世界。").unwrap()
        });
        let book = imported_book(store.import_file(&utf8).unwrap());
        assert_eq!(book.format, "txt");
        assert_eq!(book.title, "小说");
        assert!(book.author.is_none());
        assert!(book.cover_data_url.is_none());
        assert_eq!(store.read_book_text(&book.id).unwrap(), "第一章\n你好，世界。");

        let gbk_content = "第二本书\n中文内容测试";
        let (gbk_bytes, _, _) = encoding_rs::GB18030.encode(gbk_content);
        let gbk = make_source(&dir, "gbk.txt", |path| {
            fs::write(path, &gbk_bytes).unwrap()
        });
        let gbk_book = imported_book(store.import_file(&gbk).unwrap());
        assert_eq!(store.read_book_text(&gbk_book.id).unwrap(), gbk_content);

        let utf16_content = "第三本书\nUTF-16 内容";
        let mut utf16_bytes = vec![0xFF, 0xFE];
        for unit in utf16_content.encode_utf16() {
            utf16_bytes.extend_from_slice(&unit.to_le_bytes());
        }
        let utf16 = make_source(&dir, "utf16.txt", |path| {
            fs::write(path, &utf16_bytes).unwrap()
        });
        let utf16_book = imported_book(store.import_file(&utf16).unwrap());
        assert_eq!(store.read_book_text(&utf16_book.id).unwrap(), utf16_content);
    }

    #[test]
    fn empty_or_binary_txt_is_rejected() {
        let (dir, store) = store();
        let empty = make_source(&dir, "empty.txt", |path| fs::write(path, b"").unwrap());
        let blank = make_source(&dir, "blank.txt", |path| {
            fs::write(path, "  \n\t ").unwrap()
        });
        let binary = make_source(&dir, "fake.txt", |path| {
            fs::write(path, b"\x00\x01\x02\x03\x04\xFF\xFE\x00\x00").unwrap()
        });

        for source in [&empty, &blank, &binary] {
            assert!(matches!(
                store.import_file(source).unwrap(),
                ImportOutcome::Rejected { reason: RejectReason::InvalidTxt, .. }
            ));
        }
        assert!(store.list_books().unwrap().is_empty());
    }

    #[test]
    fn old_database_schema_is_migrated_for_txt() {
        let dir = tempfile::tempdir().unwrap();
        let data_dir = dir.path().join("data");
        fs::create_dir_all(&data_dir).unwrap();
        {
            let conn = Connection::open(data_dir.join(DB_FILE)).unwrap();
            conn.execute_batch(
                "CREATE TABLE books (
                    id TEXT PRIMARY KEY,
                    hash TEXT NOT NULL UNIQUE,
                    format TEXT NOT NULL CHECK(format IN ('epub', 'pdf')),
                    title TEXT NOT NULL,
                    author TEXT,
                    file_path TEXT NOT NULL,
                    cover_path TEXT,
                    imported_at INTEGER NOT NULL,
                    last_read_at INTEGER,
                    progress TEXT
                );
                INSERT INTO books (id, hash, format, title, author, file_path, cover_path, imported_at, last_read_at, progress)
                VALUES ('old', 'hash-old', 'epub', '旧书', NULL, 'library/old.epub', NULL, 1, NULL, NULL);",
            )
            .unwrap();
        }

        let store = LibraryStore::open(&data_dir).unwrap();
        let books = store.list_books().unwrap();
        assert_eq!(books.len(), 1);
        assert_eq!(books[0].title, "旧书");

        let txt = make_source(&dir, "新书.txt", |path| {
            fs::write(path, "新的文本内容").unwrap()
        });
        let imported = imported_book(store.import_file(&txt).unwrap());
        assert_eq!(imported.format, "txt");
        assert_eq!(store.list_books().unwrap().len(), 2);
    }

    #[test]
    fn remove_book_deletes_record_and_files() {
        let (dir, store) = store();
        let source = make_source(&dir, "sample.epub", |path| make_epub(path, &[]));
        let book = imported_book(store.import_file(&source).unwrap());
        let file_path = PathBuf::from(&book.file_path);

        store.remove_book(&book.id).unwrap();

        assert!(store.list_books().unwrap().is_empty());
        assert!(!file_path.exists());
    }

    #[test]
    fn save_progress_persists_and_orders_most_recent_first() {
        let (dir, store) = store();
        let first = imported_book(
            store
                .import_file(&make_source(&dir, "first.epub", |path| make_epub(path, &[])))
                .unwrap(),
        );
        let second = imported_book(
            store
                .import_file(&make_source(&dir, "second.epub", |path| {
                    make_epub(path, &[("OEBPS/extra.xhtml", "<html/>")])
                }))
                .unwrap(),
        );
        let progress = r#"{"kind":"epub","fraction":0.5}"#;

        store.save_progress(&first.id, Some(progress)).unwrap();

        let books = store.list_books().unwrap();
        assert_eq!(books[0].id, first.id);
        assert_eq!(books[0].progress.as_deref(), Some(progress));
        assert!(books[0].last_read_at.is_some());
        assert_eq!(books[1].id, second.id);
    }

    #[test]
    fn save_progress_for_unknown_book_fails() {
        let (_dir, store) = store();

        let result = store.save_progress("missing", Some("{}"));

        assert!(matches!(result, Err(LibraryError::NotFound(_))));
    }

    #[test]
    fn update_metadata_sets_title_author_and_cover() {
        let (dir, store) = store();
        let book = imported_book(
            store
                .import_file(&make_source(&dir, "raw.epub", |path| make_epub(path, &[])))
                .unwrap(),
        );
        // 1x1 transparent PNG
        let cover = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

        let updated = store
            .update_metadata(&book.id, Some("真正的书名"), Some("某作者"), Some(cover))
            .unwrap();

        assert_eq!(updated.title, "真正的书名");
        assert_eq!(updated.author.as_deref(), Some("某作者"));
        assert_eq!(updated.cover_data_url.as_deref(), Some(cover));
        let books = store.list_books().unwrap();
        assert_eq!(books[0].title, "真正的书名");
        assert_eq!(books[0].cover_data_url.as_deref(), Some(cover));
    }
}
