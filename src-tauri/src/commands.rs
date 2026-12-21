use std::path::Path;

use base64::Engine;
use tauri::State;

use crate::library::{Book, ImportOutcome, LibraryStore, RejectReason};

#[tauri::command]
pub fn list_books(store: State<'_, LibraryStore>) -> Result<Vec<Book>, String> {
    store.list_books().map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn import_books(
    paths: Vec<String>,
    store: State<'_, LibraryStore>,
) -> Result<Vec<ImportOutcome>, String> {
    Ok(paths
        .into_iter()
        .map(|path| {
            let source = Path::new(&path);
            let file_name = source
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("unknown")
                .to_string();
            match store.import_file(source) {
                Ok(outcome) => outcome,
                Err(error) => ImportOutcome::Rejected {
                    file_name,
                    reason: RejectReason::ReadFailed,
                    detail: Some(error.to_string()),
                },
            }
        })
        .collect())
}

#[tauri::command]
pub fn remove_book(id: String, store: State<'_, LibraryStore>) -> Result<(), String> {
    store.remove_book(&id).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_progress(
    id: String,
    progress: Option<String>,
    store: State<'_, LibraryStore>,
) -> Result<(), String> {
    store
        .save_progress(&id, progress.as_deref())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_book_metadata(
    id: String,
    title: Option<String>,
    author: Option<String>,
    cover_data_url: Option<String>,
    store: State<'_, LibraryStore>,
) -> Result<Book, String> {
    store
        .update_metadata(
            &id,
            title.as_deref(),
            author.as_deref(),
            cover_data_url.as_deref(),
        )
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn read_book_text(id: String, store: State<'_, LibraryStore>) -> Result<String, String> {
    store.read_book_text(&id).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn read_book_file(id: String, store: State<'_, LibraryStore>) -> Result<String, String> {
    let bytes = store.read_book_file(&id).map_err(|error| error.to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}
