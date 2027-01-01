//! API keys of the user, encrypted by Windows (DPAPI): only programs of the
//! same Windows account can read them, a copy of the file is useless elsewhere.
//! The user interface can set and delete keys, but never gets one back.

use serde_json::{Map, Value};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The services that need a key
pub const NAMES: [&str; 2] = ["claude", "openai"];

static FILE: Mutex<Option<PathBuf>> = Mutex::new(None);

/// Where the keys are. Without it none can be saved.
pub fn use_file(path: PathBuf) {
    *FILE.lock().unwrap() = Some(path);
}

pub fn get(name: &str) -> Result<Option<String>, String> {
    let file = FILE.lock().unwrap();
    file.as_deref().map_or(Ok(None), |path| read(path, name))
}

/// An empty key deletes the old one.
pub fn set(name: &str, key: &str) -> Result<(), String> {
    if !NAMES.contains(&name) {
        return Err(format!("There is no key for “{name}”"));
    }
    // Keeps its lock while writing, two changes must not overwrite each other
    let file = FILE.lock().unwrap();
    write(file.as_deref().ok_or("There is no place to save keys")?, name, key)
}

/// Which keys are there, for the settings page
pub fn status() -> Value {
    let file = FILE.lock().unwrap();
    let saved = file.as_deref().and_then(|path| load(path).ok()).unwrap_or_default();
    Value::Object(NAMES.iter().map(|name| (name.to_string(), saved.contains_key(*name).into())).collect())
}

fn load(path: &Path) -> Result<Map<String, Value>, String> {
    match std::fs::read(path) {
        Ok(data) => serde_json::from_slice(&data).map_err(|_| "The file with the API keys is damaged. Enter the keys again in the settings".to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Map::new()),
        Err(e) => Err(format!("The API keys cannot be read: {e}")),
    }
}

fn read(path: &Path, name: &str) -> Result<Option<String>, String> {
    let all = load(path)?;
    let Some(hidden) = all.get(name).and_then(|v| v.as_str()) else { return Ok(None) };
    from_hex(hidden)
        .and_then(|data| decrypt(&data))
        .and_then(|data| String::from_utf8(data).ok())
        .map(Some)
        .ok_or_else(|| "Windows cannot decrypt the API key. Enter it again in the settings".to_string())
}

fn write(path: &Path, name: &str, key: &str) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("The API key cannot be saved: {e}");
    // A damaged file holds nothing that could be saved
    let mut all = load(path).unwrap_or_default();
    let key = key.trim();
    if key.is_empty() {
        all.remove(name);
    } else {
        let hidden = encrypt(key.as_bytes()).ok_or("Windows cannot encrypt the API key")?;
        all.insert(name.to_string(), to_hex(&hidden).into());
    }
    if let Some(folder) = path.parent() {
        std::fs::create_dir_all(folder).map_err(failed)?;
    }
    let new = path.with_extension("new");
    std::fs::write(&new, Value::Object(all).to_string()).map_err(failed)?;
    std::fs::rename(&new, path).map_err(failed)
}

fn to_hex(data: &[u8]) -> String {
    data.iter().map(|b| format!("{b:02x}")).collect()
}

fn from_hex(text: &str) -> Option<Vec<u8>> {
    if text.len() % 2 != 0 || !text.is_ascii() {
        return None;
    }
    (0..text.len()).step_by(2).map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok()).collect()
}

#[cfg(windows)]
fn convert(data: &[u8], protect: bool) -> Option<Vec<u8>> {
    use std::ptr::{null, null_mut};
    use winapi::um::dpapi::{CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN};
    use winapi::um::winbase::LocalFree;
    use winapi::um::wincrypt::DATA_BLOB;
    let mut input = DATA_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut output = DATA_BLOB { cbData: 0, pbData: null_mut() };
    unsafe {
        let ok = if protect {
            CryptProtectData(&mut input, null(), null_mut(), null_mut(), null_mut(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptUnprotectData(&mut input, null_mut(), null_mut(), null_mut(), null_mut(), CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        };
        if ok == 0 {
            return None;
        }
        let result = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData.cast());
        Some(result)
    }
}

#[cfg(windows)]
fn encrypt(data: &[u8]) -> Option<Vec<u8>> { convert(data, true) }
#[cfg(windows)]
fn decrypt(data: &[u8]) -> Option<Vec<u8>> { convert(data, false) }

// Never in plain text, so there are no keys on other systems
#[cfg(not(windows))]
fn encrypt(_data: &[u8]) -> Option<Vec<u8>> { None }
#[cfg(not(windows))]
fn decrypt(_data: &[u8]) -> Option<Vec<u8>> { None }

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn keys_are_encrypted_replaced_and_deleted() {
        let folder = std::env::temp_dir().join(format!("kf-keys-{}", std::process::id()));
        let path = folder.join("keys.json");
        assert_eq!(read(&path, "claude"), Ok(None));
        write(&path, "claude", " sk-first \n").unwrap();
        write(&path, "openai", "sk-other").unwrap();
        write(&path, "claude", "sk-second").unwrap();
        assert_eq!(read(&path, "claude"), Ok(Some("sk-second".into())));
        assert_eq!(read(&path, "openai"), Ok(Some("sk-other".into())));

        let text = std::fs::read_to_string(&path).unwrap();
        assert!(!text.contains("sk-") && !text.contains(&to_hex(b"sk-second")), "{text}");

        write(&path, "claude", "").unwrap();
        assert_eq!(read(&path, "claude"), Ok(None));
        assert_eq!(read(&path, "openai"), Ok(Some("sk-other".into())));

        // From another account or computer
        std::fs::write(&path, r#"{"openai":"00ff"}"#).unwrap();
        assert!(read(&path, "openai").unwrap_err().contains("Enter it again"));
        std::fs::write(&path, "{").unwrap();
        assert!(read(&path, "openai").is_err());
        write(&path, "openai", "sk-new").unwrap();
        assert_eq!(read(&path, "openai"), Ok(Some("sk-new".into())));
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
