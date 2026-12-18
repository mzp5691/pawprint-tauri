#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::{env, fs};
use std::path::PathBuf;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

const NOTE_FIELDS: [&str; 11] = [
    "type",
    "title",
    "content",
    "reminderTime",
    "opacity",
    "alwaysOnTop",
    "completed",
    "x",
    "y",
    "width",
    "height",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Note {
    id: String,
    #[serde(rename = "type")]
    note_type: String,
    title: String,
    content: String,
    reminder_time: Option<String>,
    opacity: f64,
    always_on_top: bool,
    completed: bool,
    x: Option<i64>,
    y: Option<i64>,
    width: i64,
    height: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    theme: String,
    accent_color: String,
    sort_order: String,
    main_window_pinned: bool,
    main_window_opacity: f64,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "light".into(),
            accent_color: "#66bb6a".into(),
            sort_order: "desc".into(),
            main_window_pinned: false,
            main_window_opacity: 1.0,
        }
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Database {
    #[serde(default)]
    notes: Map<String, Value>,
    #[serde(default)]
    settings: Map<String, Value>,
    #[serde(default)]
    main_window_bounds: Option<Value>,
}

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("config.json"))
}

fn legacy_electron_store_path() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let appdata = env::var("APPDATA").ok()?;
        Some(PathBuf::from(appdata).join("pawprint").join("config.json"))
    }
    #[cfg(not(windows))]
    {
        let _ = env::var("HOME").ok()?;
        None
    }
}

fn read_database(app: &AppHandle) -> Result<Database, String> {
    let path = store_path(app)?;
    if !path.exists() {
        if let Some(legacy) = legacy_electron_store_path() {
            if legacy.exists() {
                let raw = fs::read_to_string(&legacy).map_err(|error| error.to_string())?;
                fs::write(&path, raw).map_err(|error| error.to_string())?;
            }
        }
        if !path.exists() {
            return Ok(Database::default());
        }
    }

    let raw = fs::read_to_string(path).map_err(|error| error.to_string())?;
    if raw.trim().is_empty() {
        return Ok(Database::default());
    }

    if let Ok(database) = serde_json::from_str::<Database>(&raw) {
        return Ok(database);
    }

    let legacy: Vec<Value> =
        serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    let mut database = Database::default();
    for note in legacy {
        let id = string_value(note.get("id"), "");
        if valid_note_id(&id) {
            database.notes.insert(id, note);
        }
    }
    Ok(database)
}

fn write_database(app: &AppHandle, database: &Database) -> Result<(), String> {
    let path = store_path(app)?;
    let temporary = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(database).map_err(|error| error.to_string())?;
    fs::write(&temporary, json).map_err(|error| error.to_string())?;
    if path.exists() {
        fs::remove_file(&path).map_err(|error| error.to_string())?;
    }
    fs::rename(&temporary, &path).map_err(|error| error.to_string())
}

fn valid_note_id(id: &str) -> bool {
    let Some(rest) = id.strip_prefix("note-") else {
        return false;
    };
    let (timestamp, suffix) = match rest.split_once('-') {
        Some((timestamp, suffix)) => (timestamp, Some(suffix)),
        None => (rest, None),
    };
    if timestamp.is_empty() || !timestamp.bytes().all(|byte| byte.is_ascii_digit()) {
        return false;
    }
    match suffix {
        Some(suffix) => {
            !suffix.is_empty()
                && suffix.len() <= 10
                && suffix.bytes().all(|byte| byte.is_ascii_alphanumeric())
        }
        None => true,
    }
}

fn string_value(value: Option<&Value>, fallback: &str) -> String {
    match value {
        Some(Value::String(value)) => value.clone(),
        Some(Value::Number(value)) => value.to_string(),
        _ => fallback.to_string(),
    }
}

fn bool_value(value: Option<&Value>, fallback: bool) -> bool {
    match value {
        Some(Value::Bool(value)) => *value,
        _ => fallback,
    }
}

fn number_value(value: Option<&Value>, fallback: f64) -> f64 {
    match value {
        Some(Value::Number(value)) => value.as_f64().unwrap_or(fallback),
        Some(Value::String(value)) => value.parse().unwrap_or(fallback),
        _ => fallback,
    }
}

fn clamp(value: f64, minimum: f64, maximum: f64, fallback: f64) -> f64 {
    if !value.is_finite() {
        return fallback;
    }
    value.min(maximum).max(minimum)
}

fn coordinate_value(value: Option<&Value>) -> Option<i64> {
    match value {
        Some(Value::Null) | None => None,
        _ => {
            let number = number_value(value, f64::NAN);
            if number.is_finite() {
                Some(number.round() as i64)
            } else {
                None
            }
        }
    }
}

fn reminder_time_value(value: Option<&Value>) -> Option<String> {
    match value {
        Some(Value::String(value)) if !value.trim().is_empty() => Some(value.clone()),
        _ => None,
    }
}

fn normalize_note(id: &str, source: &Value) -> Note {
    let note_type = string_value(source.get("type"), "note");
    let opacity = clamp(number_value(source.get("opacity"), 0.95), 0.3, 1.0, 0.95);
    let width = clamp(number_value(source.get("width"), 320.0), 180.0, 2000.0, 320.0).round() as i64;
    let height = clamp(number_value(source.get("height"), 420.0), 120.0, 2000.0, 420.0).round() as i64;

    Note {
        id: id.to_string(),
        note_type: if note_type == "reminder" { "reminder" } else { "note" }.into(),
        title: string_value(source.get("title"), ""),
        content: string_value(source.get("content"), ""),
        reminder_time: reminder_time_value(source.get("reminderTime")),
        opacity,
        always_on_top: bool_value(source.get("alwaysOnTop"), false),
        completed: bool_value(source.get("completed"), false),
        x: coordinate_value(source.get("x")),
        y: coordinate_value(source.get("y")),
        width,
        height,
    }
}

fn note_value(note: &Note) -> Value {
    serde_json::to_value(note).unwrap_or_else(|_| json!({}))
}

fn read_notes(app: &AppHandle) -> Result<Map<String, Value>, String> {
    let database = read_database(app)?;
    Ok(database
        .notes
        .into_iter()
        .filter(|(id, _)| valid_note_id(id))
        .map(|(id, note)| (id.clone(), note_value(&normalize_note(&id, &note))))
        .collect())
}

fn write_notes(app: &AppHandle, notes: Map<String, Value>) -> Result<(), String> {
    let mut database = read_database(app)?;
    database.notes = notes;
    write_database(app, &database)
}

fn is_empty_note(note: &Note) -> bool {
    if note.note_type == "reminder" && note.reminder_time.is_some() {
        return false;
    }
    note.title.trim().is_empty() && note.content.trim().is_empty()
}

fn notify_notes_changed(app: &AppHandle) {
    let _ = app.emit("notes:changed", ());
}

fn apply_note_window_state(app: &AppHandle, note: &Note) {
    if let Some(window) = app.get_webview_window(&note.id) {
        let _ = window.set_always_on_top(note.always_on_top);
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn create_note_window(app: &AppHandle, note_id: &str) -> Result<(), String> {
    if !valid_note_id(note_id) {
        return Err("Invalid note id".into());
    }

    if let Some(window) = app.get_webview_window(note_id) {
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }

    let notes = read_notes(app)?;
    let source = notes
        .get(note_id)
        .cloned()
        .unwrap_or_else(|| json!({ "id": note_id }));
    let note = normalize_note(note_id, &source);
    let url = format!("index.html?type=note&id={note_id}");
    let mut builder = WebviewWindowBuilder::new(app, note_id, WebviewUrl::App(url.into()))
        .title(if note.title.is_empty() { "爪印" } else { &note.title })
        .inner_size(note.width as f64, note.height as f64)
        .min_inner_size(240.0, 220.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(note.always_on_top);

    if let (Some(x), Some(y)) = (note.x, note.y) {
        builder = builder.position(x as f64, y as f64);
    }

    let window = builder.build().map_err(|error| error.to_string())?;

    let remove_app = app.clone();
    let remove_id = note_id.to_string();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            let _ = remove_if_empty(&remove_app, &remove_id);
        }
    });

    Ok(())
}

fn remove_if_empty(app: &AppHandle, note_id: &str) -> Result<bool, String> {
    if !valid_note_id(note_id) {
        return Err("Invalid note id".into());
    }
    let notes = read_notes(app)?;
    let Some(note) = notes.get(note_id) else {
        return Ok(false);
    };
    let note = normalize_note(note_id, note);
    if !is_empty_note(&note) {
        return Ok(false);
    }

    let mut notes = notes;
    notes.remove(note_id);
    write_notes(app, notes)?;
    notify_notes_changed(app);
    Ok(true)
}

fn normalize_settings(source: &Map<String, Value>) -> Settings {
    let defaults = Settings::default();
    let theme = string_value(source.get("theme"), &defaults.theme);
    let accent_color = string_value(source.get("accentColor"), &defaults.accent_color);
    let accent_color = if is_hex_color(&accent_color) {
        accent_color.to_lowercase()
    } else {
        defaults.accent_color
    };
    let sort_order = string_value(source.get("sortOrder"), &defaults.sort_order);
    let main_window_opacity = clamp(
        number_value(source.get("mainWindowOpacity"), defaults.main_window_opacity),
        0.3,
        1.0,
        defaults.main_window_opacity,
    );

    Settings {
        theme: if theme == "dark" { "dark" } else { "light" }.into(),
        accent_color,
        sort_order: if sort_order == "asc" { "asc" } else { "desc" }.into(),
        main_window_pinned: bool_value(
            source.get("mainWindowPinned"),
            defaults.main_window_pinned,
        ),
        main_window_opacity,
    }
}

fn is_hex_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn normalized_setting(key: &str, value: &Value) -> Result<Value, String> {
    match key {
        "theme" => Ok(json!(if string_value(Some(value), "light") == "dark" {
            "dark"
        } else {
            "light"
        })),
        "accentColor" => {
            let color = string_value(Some(value), "#66bb6a");
            if is_hex_color(&color) {
                Ok(json!(color.to_lowercase()))
            } else {
                Ok(json!("#66bb6a"))
            }
        }
        "sortOrder" => Ok(json!(if string_value(Some(value), "desc") == "asc" {
            "asc"
        } else {
            "desc"
        })),
        "mainWindowPinned" => Ok(json!(bool_value(Some(value), false))),
        "mainWindowOpacity" => Ok(json!(clamp(
            number_value(Some(value), 1.0),
            0.3,
            1.0,
            1.0
        ))),
        _ => Err(format!("Unsupported setting: {key}")),
    }
}

fn update_setting(app: &AppHandle, key: &str, value: Value) -> Result<Value, String> {
    let normalized = normalized_setting(key, &value)?;
    let mut database = read_database(app)?;
    database.settings.insert(key.to_string(), normalized.clone());
    write_database(app, &database)?;

    if key == "mainWindowPinned" {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_always_on_top(normalized.as_bool().unwrap_or(false));
        }
    }

    Ok(normalized)
}

#[tauri::command]
fn notes_list(app: AppHandle) -> Result<Value, String> {
    Ok(Value::Object(read_notes(&app)?))
}

#[tauri::command]
fn notes_save(app: AppHandle, note_id: String, data: Value) -> Result<Note, String> {
    if !valid_note_id(&note_id) {
        return Err("Invalid note id".into());
    }

    let notes = read_notes(&app)?;
    let current = notes
        .get(&note_id)
        .cloned()
        .unwrap_or_else(|| json!({ "id": &note_id }));
    let mut merged = current.as_object().cloned().unwrap_or_default();
    if let Some(patch) = data.as_object() {
        for (key, value) in patch {
            if NOTE_FIELDS.contains(&key.as_str()) {
                merged.insert(key.clone(), value.clone());
            }
        }
    }

    let note = normalize_note(&note_id, &Value::Object(merged));
    let mut notes = notes;
    notes.insert(note_id, note_value(&note));
    write_notes(&app, notes)?;
    apply_note_window_state(&app, &note);
    notify_notes_changed(&app);
    Ok(note)
}

#[tauri::command]
fn notes_update(app: AppHandle, note_id: String, patch: Value) -> Result<Note, String> {
    notes_save(app, note_id, patch)
}

#[tauri::command]
fn notes_delete(app: AppHandle, note_id: String) -> Result<bool, String> {
    if !valid_note_id(&note_id) {
        return Err("Invalid note id".into());
    }

    let mut notes = read_notes(&app)?;
    let existed = notes.remove(&note_id).is_some();
    if existed {
        write_notes(&app, notes)?;
    }
    if let Some(window) = app.get_webview_window(&note_id) {
        let _ = window.close();
    }
    notify_notes_changed(&app);
    Ok(existed)
}

#[tauri::command]
fn notes_open(app: AppHandle, note_id: String, _options: Option<Value>) -> Result<(), String> {
    create_note_window(&app, &note_id)
}

#[tauri::command]
fn settings_get(app: AppHandle) -> Result<Settings, String> {
    let database = read_database(&app)?;
    Ok(normalize_settings(&database.settings))
}

#[tauri::command]
fn settings_set(app: AppHandle, key: String, value: Value) -> Result<Value, String> {
    update_setting(&app, &key, value)
}

#[tauri::command]
fn window_minimize(window: tauri::Window) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

#[tauri::command]
fn window_toggle_maximize(window: tauri::Window) -> Result<(), String> {
    if window.is_maximized().map_err(|error| error.to_string())? {
        window.unmaximize().map_err(|error| error.to_string())
    } else {
        window.maximize().map_err(|error| error.to_string())
    }
}

#[tauri::command]
fn window_close(window: tauri::Window) -> Result<(), String> {
    if window.label() == "main" {
        window.hide().map_err(|error| error.to_string())?;
    } else {
        window.close().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn window_set_always_on_top(
    app: AppHandle,
    window: tauri::Window,
    flag: bool,
) -> Result<bool, String> {
    window
        .set_always_on_top(flag)
        .map_err(|error| error.to_string())?;
    if window.label() == "main" {
        update_setting(&app, "mainWindowPinned", json!(flag))?;
    }
    Ok(flag)
}

#[tauri::command]
fn window_set_opacity(app: AppHandle, window: tauri::Window, opacity: f64) -> Result<f64, String> {
    let opacity = clamp(opacity, 0.3, 1.0, 1.0);
    if window.label() == "main" {
        update_setting(&app, "mainWindowOpacity", json!(opacity))?;
    }
    Ok(opacity)
}

#[tauri::command]
fn window_show_main(app: AppHandle) -> Result<(), String> {
    show_main_window(&app);
    Ok(())
}

#[tauri::command]
fn window_get_bounds(app: AppHandle) -> Result<Value, String> {
    let database = read_database(&app)?;
    Ok(database.main_window_bounds.unwrap_or(Value::Null))
}

#[tauri::command]
fn window_save_bounds(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let mut database = read_database(&app)?;
    database.main_window_bounds = Some(json!({
        "x": x.round() as i64,
        "y": y.round() as i64,
        "width": width.round() as i64,
        "height": height.round() as i64
    }));
    write_database(&app, &database)
}

fn setup_tray(app: &AppHandle) -> Result<(), String> {
    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let new_note = MenuItem::with_id(app, "new-note", "新建便签", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)
        .map_err(|error| error.to_string())?;
    let menu = Menu::with_items(app, &[&show, &new_note, &quit])
        .map_err(|error| error.to_string())?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "new-note" => {
                show_main_window(app);
                let _ = app.emit("shortcut:create-note", ());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let tray = builder.build(app).map_err(|error| error.to_string())?;
    app.manage(tray);
    Ok(())
}

fn setup_global_shortcuts(app: &AppHandle) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

    let ctrl_n = Shortcut::new(Some(Modifiers::CONTROL), Code::KeyN);
    let ctrl_shift_s = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyS);
    let handler_n = ctrl_n.clone();
    let handler_shift_s = ctrl_shift_s.clone();

    app.plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app, shortcut, event| {
                if event.state() != ShortcutState::Pressed {
                    return;
                }
                if shortcut == &handler_n {
                    show_main_window(app);
                    let _ = app.emit("shortcut:create-note", ());
                } else if shortcut == &handler_shift_s {
                    show_main_window(app);
                }
            })
            .build(),
    )
    .map_err(|error| error.to_string())?;

    app.global_shortcut()
        .register(ctrl_n)
        .map_err(|error| error.to_string())?;
    app.global_shortcut()
        .register(ctrl_shift_s)
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .setup(|app| {
            let handle = app.handle().clone();
            setup_global_shortcuts(&handle)?;
            setup_tray(&handle)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            notes_list,
            notes_save,
            notes_update,
            notes_delete,
            notes_open,
            settings_get,
            settings_set,
            window_minimize,
            window_toggle_maximize,
            window_close,
            window_set_always_on_top,
            window_set_opacity,
            window_show_main,
            window_get_bounds,
            window_save_bounds
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
