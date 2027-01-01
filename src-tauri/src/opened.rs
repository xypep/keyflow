//! A `.keyflow` file that was opened in Windows, usually with a double click.
//! The page shows what is inside, nothing is imported on its own.
//!
//! The page only knows the file by its number. So it can neither read nor
//! throw away any other file.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Exported macros have a few kilobytes
const MAX_SIZE: u64 = 20 * 1024 * 1024;

#[derive(Default)]
struct Last {
    id: u32,
    path: Option<PathBuf>,
    /// The page has asked for it
    seen: bool,
}

#[derive(Default)]
pub struct Opened(Mutex<Last>);

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OpenedFile {
    pub id: u32,
    pub name: String,
    /// Only files from there are cleaned up, others were put where they are on purpose
    pub in_downloads: bool,
}

impl Opened {
    /// Look for a file in the arguments of the program. Returns whether there is one.
    pub fn from_args<S: AsRef<str>>(&self, args: &[S], cwd: &Path) -> bool {
        let is_macro = |p: &PathBuf| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("keyflow"));
        // The first one is the program itself
        let Some(path) = args.iter().skip(1).map(|a| cwd.join(a.as_ref())).find(is_macro) else { return false };
        let mut last = self.0.lock().unwrap();
        *last = Last { id: last.id + 1, path: Some(path), seen: false };
        true
    }

    /// The file that was opened last, if the page has not got it yet
    pub fn take(&self, downloads: Option<&Path>) -> Option<OpenedFile> {
        let mut last = self.0.lock().unwrap();
        if std::mem::replace(&mut last.seen, true) {
            return None;
        }
        let path = last.path.as_ref()?;
        let name = path.file_name()?.to_string_lossy().into_owned();
        Some(OpenedFile { id: last.id, name, in_downloads: is_inside(path, downloads) })
    }

    pub fn path(&self, id: u32) -> Result<PathBuf, String> {
        let last = self.0.lock().unwrap();
        last.path.clone().filter(|_| last.id == id).ok_or_else(|| "Another file was opened since then".to_string())
    }
}

/// Whether the file is in the folder or below. Compares the real paths, so
/// neither `..` nor links nor upper and lower case matter.
pub fn is_inside(path: &Path, folder: Option<&Path>) -> bool {
    let real = |p: &Path| std::fs::canonicalize(p).ok();
    matches!((real(path), folder.and_then(real)), (Some(path), Some(folder)) if path.starts_with(&folder))
}

pub fn read(path: &Path) -> Result<Vec<u8>, String> {
    let size = std::fs::metadata(path).map_err(|e| format!("The file cannot be read: {e}"))?.len();
    if size > MAX_SIZE {
        return Err(format!("The file is too large ({} MB)", size / 1024 / 1024));
    }
    std::fs::read(path).map_err(|e| format!("The file cannot be read: {e}"))
}

/// Move a file to the recycle bin. Where there is none, like on a network drive
/// or a USB stick, the file stays: Windows would delete it for good.
#[cfg(windows)]
pub fn trash(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use winapi::um::fileapi::GetDriveTypeW;
    use winapi::um::shellapi::{
        SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FO_DELETE, SHFILEOPSTRUCTW,
    };
    use winapi::um::winbase::DRIVE_FIXED;

    let path = std::path::absolute(path).map_err(|e| e.to_string())?;
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0, 0]).collect::<Vec<u16>>();
    let root = path.ancestors().last().unwrap_or(&path);
    if unsafe { GetDriveTypeW(wide(root).as_ptr()) } != DRIVE_FIXED {
        return Err("This drive has no recycle bin".to_string());
    }
    let from = wide(&path);
    let mut operation: SHFILEOPSTRUCTW = unsafe { std::mem::zeroed() };
    operation.wFunc = FO_DELETE as u32;
    operation.pFrom = from.as_ptr();
    operation.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT;
    match unsafe { SHFileOperationW(&mut operation) } {
        0 if operation.fAnyOperationsAborted == 0 => Ok(()),
        code => Err(format!("Windows could not move it to the recycle bin (error {code})")),
    }
}

#[cfg(not(windows))]
pub fn trash(_path: &Path) -> Result<(), String> {
    Err("Only supported on Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("keyflow-opened-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn finds_the_file_in_the_arguments() {
        let opened = Opened::default();
        let cwd = Path::new(r"C:\here");
        assert!(!opened.from_args(&["keyflow.exe"], cwd));
        assert!(!opened.from_args(&["a.keyflow", "--quit", "note.txt"], cwd));
        assert_eq!(opened.take(None), None);

        assert!(opened.from_args(&["keyflow.exe", "Mein Makro.KeyFlow"], cwd));
        assert_eq!(opened.take(None), Some(OpenedFile { id: 1, name: "Mein Makro.KeyFlow".into(), in_downloads: false }));
        assert_eq!(opened.take(None), None, "only once");
        assert_eq!(opened.path(1).unwrap(), cwd.join("Mein Makro.KeyFlow"));

        assert!(opened.from_args(&["keyflow.exe", r"D:\b.keyflow"], cwd));
        assert!(opened.path(1).is_err(), "an old number must not hit the new file");
        assert_eq!(opened.path(2).unwrap(), Path::new(r"D:\b.keyflow"));
    }

    #[test]
    fn knows_what_is_in_the_downloads_folder() {
        let dir = folder("downloads");
        let (downloads, other) = (dir.join("Downloads"), dir.join("Downloads-old"));
        for path in [&downloads.join("sub"), &other] {
            std::fs::create_dir_all(path).unwrap();
            std::fs::write(path.join("a.keyflow"), b"x").unwrap();
        }
        let inside = |path: PathBuf| is_inside(&path, Some(&downloads));
        assert!(inside(downloads.join("sub").join("a.keyflow")));
        assert!(!inside(other.join("a.keyflow")), "a similar name is not enough");
        assert!(!inside(downloads.join("..").join("Downloads-old").join("a.keyflow")));
        assert!(!inside(downloads.join("missing.keyflow")));
        assert!(!is_inside(&other.join("a.keyflow"), None));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn reads_only_files_of_a_sensible_size() {
        let dir = folder("read");
        let file = dir.join("a.keyflow");
        assert!(read(&file).is_err());
        std::fs::write(&file, b"abc").unwrap();
        assert_eq!(read(&file).unwrap(), b"abc");
        std::fs::File::create(&file).unwrap().set_len(MAX_SIZE + 1).unwrap();
        assert!(read(&file).unwrap_err().contains("too large"));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn does_not_delete_where_there_is_no_recycle_bin() {
        assert!(trash(Path::new(r"\\localhost\no-such-share\a.keyflow")).unwrap_err().contains("no recycle bin"));
        assert!(trash(&folder("trash").join("missing.keyflow")).is_err());
    }
}
