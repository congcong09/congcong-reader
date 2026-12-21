pub mod commands;
pub mod library;

use library::LibraryStore;
use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // Book copies can be large, so keep them out of the Windows roaming
            // profile. macOS keeps its existing directory so installed libraries
            // and reading progress stay where they are.
            let data_dir = if cfg!(target_os = "windows") {
                app.path().app_local_data_dir()?
            } else {
                app.path().app_data_dir()?
            };
            let store = LibraryStore::open(&data_dir)?;
            app.manage(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_books,
            commands::import_books,
            commands::remove_book,
            commands::save_progress,
            commands::update_book_metadata,
            commands::read_book_file,
            commands::read_book_text,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
