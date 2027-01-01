use std::fs;
use std::path::Path;
#[cfg(windows)]
use std::process::Command;
#[cfg(windows)]
use crate::process::{ps_escape, CommandRunner};

/// Open a file or folder with the default application
pub fn open_file(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Opening: {}", path);
    #[cfg(windows)]
    {
        crate::process::shell_open(path).map_err(|e| format!("Failed to open file: {}", e))?;
    }
    Ok(())
}

/// Move or rename a file/folder
pub fn move_file(source: &str, destination: &str) -> Result<(), String> {
    eprintln!("[FileOps] Moving: {} -> {}", source, destination);
    fs::rename(source, destination)
        .map_err(|e| format!("Failed to move '{}' to '{}': {}", source, destination, e))
}

/// Copy a file
pub fn copy_file(source: &str, destination: &str) -> Result<(), String> {
    eprintln!("[FileOps] Copying: {} -> {}", source, destination);
    let src = Path::new(source);
    if src.is_dir() {
        copy_dir_recursive(src, Path::new(destination))
    } else {
        fs::copy(source, destination)
            .map(|_| ())
            .map_err(|e| format!("Failed to copy '{}' to '{}': {}", source, destination, e))
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("Failed to create dir {:?}: {}", dst, e))?;
    for entry in fs::read_dir(src).map_err(|e| format!("Failed to read dir {:?}: {}", src, e))? {
        let entry = entry.map_err(|e| e.to_string())?;
        let src_path = entry.path();
        let dst_path = dst.join(entry.file_name());
        if src_path.is_dir() {
            copy_dir_recursive(&src_path, &dst_path)?;
        } else {
            fs::copy(&src_path, &dst_path).map_err(|e| format!("Copy failed: {}", e))?;
        }
    }
    Ok(())
}

/// Move file to Recycle Bin using PowerShell
pub fn trash_file(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Trashing: {}", path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let script = format!(
            "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::{}('{}', 'OnlyErrorDialogs', 'SendToRecycleBin')",
            if Path::new(path).is_dir() { "DeleteDirectory" } else { "DeleteFile" },
            ps_escape(path)
        );
        let output = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(0x08000000)
            .output_cancellable()
            .map_err(|e| format!("Failed to trash file: {}", e))?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Trash failed: {}", stderr));
        }
    }
    Ok(())
}

/// Permanently delete a file or folder
pub fn delete_file(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Deleting: {}", path);
    let p = Path::new(path);
    if p.is_dir() {
        fs::remove_dir_all(path)
            .map_err(|e| format!("Failed to delete directory '{}': {}", path, e))
    } else {
        fs::remove_file(path)
            .map_err(|e| format!("Failed to delete file '{}': {}", path, e))
    }
}

/// Create a new folder
pub fn create_folder(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Creating folder: {}", path);
    fs::create_dir_all(path)
        .map_err(|e| format!("Failed to create folder '{}': {}", path, e))
}

/// Read file contents to a string
pub fn read_file(path: &str) -> Result<String, String> {
    eprintln!("[FileOps] Reading: {}", path);
    fs::read_to_string(path)
        .map_err(|e| format!("Failed to read file '{}': {}", path, e))
}

/// Write or append text to a file
pub fn write_file(path: &str, text: &str, append: bool) -> Result<(), String> {
    eprintln!("[FileOps] Writing to: {} (append={})", path, append);
    if append {
        use std::io::Write;
        let mut file = std::fs::OpenOptions::new()
            .append(true)
            .create(true)
            .open(path)
            .map_err(|e| format!("Failed to open file '{}': {}", path, e))?;
        file.write_all(text.as_bytes())
            .map_err(|e| format!("Failed to write to '{}': {}", path, e))
    } else {
        fs::write(path, text)
            .map_err(|e| format!("Failed to write file '{}': {}", path, e))
    }
}

/// Get a file attribute
pub fn get_file_attribute(path: &str, attribute: &str) -> Result<String, String> {
    eprintln!("[FileOps] Getting attribute '{}' of: {}", attribute, path);
    if attribute == "exists" {
        return Ok(Path::new(path).exists().to_string());
    }
    let metadata = fs::metadata(path)
        .map_err(|e| format!("Failed to get metadata for '{}': {}", path, e))?;

    match attribute {
        "size" => Ok(metadata.len().to_string()),
        "is_file" => Ok(metadata.is_file().to_string()),
        "is_dir" => Ok(metadata.is_dir().to_string()),
        "modified" => {
            metadata.modified()
                .map(|t| {
                    t.duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_secs().to_string())
                        .unwrap_or_else(|_| "0".to_string())
                })
                .map_err(|e| format!("Failed to get modified time: {}", e))
        }
        "created" => {
            metadata.created()
                .map(|t| {
                    t.duration_since(std::time::UNIX_EPOCH)
                        .map(|d| d.as_secs().to_string())
                        .unwrap_or_else(|_| "0".to_string())
                })
                .map_err(|e| format!("Failed to get created time: {}", e))
        }
        _ => Err(format!("Unknown file attribute: {}", attribute)),
    }
}

/// Rename a file within the same directory
pub fn rename_file(path: &str, new_name: &str) -> Result<(), String> {
    eprintln!("[FileOps] Renaming: {} -> {}", path, new_name);
    let p = Path::new(path);
    let parent = p.parent()
        .ok_or_else(|| format!("Cannot determine parent directory of '{}'", path))?;
    let new_path = parent.join(new_name);
    fs::rename(path, &new_path)
        .map_err(|e| format!("Failed to rename '{}' to '{}': {}", path, new_path.display(), e))
}

/// Duplicate a file with an auto-numbered suffix (e.g., file_copy1.txt, file_copy2.txt)
pub fn duplicate_file(path: &str) -> Result<String, String> {
    eprintln!("[FileOps] Duplicating: {}", path);
    let p = Path::new(path);

    if !p.exists() {
        return Err(format!("File not found: {}", path));
    }

    let parent = p.parent().unwrap_or_else(|| Path::new("."));
    let stem = p.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = p.extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    let mut counter = 1;
    loop {
        let new_name = format!("{}_copy{}{}", stem, counter, ext);
        let new_path = parent.join(&new_name);
        if !new_path.exists() {
            fs::copy(path, &new_path)
                .map_err(|e| format!("Failed to duplicate '{}': {}", path, e))?;
            let result = new_path.to_string_lossy().to_string();
            eprintln!("[FileOps] Duplicated to: {}", result);
            return Ok(result);
        }
        counter += 1;
        if counter > 9999 {
            return Err("Too many copies exist".to_string());
        }
    }
}

/// Reveal a file in Windows Explorer (select it in its parent folder)
pub fn reveal_file(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Revealing: {}", path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("explorer.exe")
            .args(["/select,", path])
            .creation_flags(0x08000000)
            .spawn_detached()
            .map_err(|e| format!("Failed to reveal file: {}", e))?;
    }

    #[cfg(not(windows))]
    {
        let _ = path;
        return Err("Reveal file not supported on this platform".to_string());
    }

    Ok(())
}

/// Create a file with a unique name. If the path already exists, try appending _1, _2, etc.
/// Returns the actual path of the created file.
pub fn create_unique_file(path: &str) -> Result<String, String> {
    eprintln!("[FileOps] Creating unique file: {}", path);
    let p = Path::new(path);

    if !p.exists() {
        fs::write(path, "")
            .map_err(|e| format!("Failed to create file '{}': {}", path, e))?;
        return Ok(path.to_string());
    }

    let parent = p.parent().unwrap_or_else(|| Path::new("."));
    let stem = p.file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = p.extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    let mut counter = 1;
    loop {
        let new_name = format!("{}_{}{}", stem, counter, ext);
        let new_path = parent.join(&new_name);
        if !new_path.exists() {
            fs::write(&new_path, "")
                .map_err(|e| format!("Failed to create file '{}': {}", new_path.display(), e))?;
            let result = new_path.to_string_lossy().to_string();
            eprintln!("[FileOps] Created: {}", result);
            return Ok(result);
        }
        counter += 1;
        if counter > 9999 {
            return Err("Too many numbered files exist".to_string());
        }
    }
}

/// Recursively delete a folder and all of its contents
pub fn recursive_delete(path: &str) -> Result<(), String> {
    eprintln!("[FileOps] Recursively deleting: {}", path);
    let p = Path::new(path);
    if !p.exists() {
        return Err(format!("Path does not exist: {}", path));
    }
    if p.is_dir() {
        fs::remove_dir_all(path)
            .map_err(|e| format!("Failed to recursively delete '{}': {}", path, e))
    } else {
        fs::remove_file(path)
            .map_err(|e| format!("Failed to delete file '{}': {}", path, e))
    }
}
