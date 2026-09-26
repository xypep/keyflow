use std::ptr;

#[cfg(windows)]
use winapi::um::wingdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject,
    GetDIBits, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    SRCCOPY,
};
#[cfg(windows)]
use winapi::um::winuser::{GetDC, GetSystemMetrics, ReleaseDC, SM_CXSCREEN, SM_CYSCREEN};

/// Region of the screen to capture
#[derive(Debug, Clone)]
pub struct ScreenRegion {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Raw pixel data (BGRA format, 4 bytes per pixel)
pub struct CaptureResult {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>, // BGRA
}

/// Capture a region of the screen. If region is zero-sized, captures full screen.
#[cfg(windows)]
pub fn capture_screen(region: Option<ScreenRegion>) -> Result<CaptureResult, String> {
    unsafe {
        let screen_dc = GetDC(ptr::null_mut());
        if screen_dc.is_null() {
            return Err("Failed to get screen DC".into());
        }

        let (x, y, width, height) = match region {
            Some(r) if r.width > 0 && r.height > 0 => (r.x, r.y, r.width, r.height),
            _ => {
                let w = GetSystemMetrics(SM_CXSCREEN);
                let h = GetSystemMetrics(SM_CYSCREEN);
                (0, 0, w, h)
            }
        };

        let mem_dc = CreateCompatibleDC(screen_dc);
        if mem_dc.is_null() {
            ReleaseDC(ptr::null_mut(), screen_dc);
            return Err("Failed to create compatible DC".into());
        }

        let bitmap = CreateCompatibleBitmap(screen_dc, width, height);
        if bitmap.is_null() {
            DeleteDC(mem_dc);
            ReleaseDC(ptr::null_mut(), screen_dc);
            return Err("Failed to create bitmap".into());
        }

        let old_bmp = SelectObject(mem_dc, bitmap as *mut _);
        BitBlt(mem_dc, 0, 0, width, height, screen_dc, x, y, SRCCOPY);
        SelectObject(mem_dc, old_bmp);

        // Extract pixel data
        let mut bi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                biSizeImage: 0,
                biXPelsPerMeter: 0,
                biYPelsPerMeter: 0,
                biClrUsed: 0,
                biClrImportant: 0,
            },
            bmiColors: [std::mem::zeroed()],
        };

        let pixel_count = (width * height * 4) as usize;
        let mut pixels = vec![0u8; pixel_count];

        let result = GetDIBits(
            mem_dc,
            bitmap,
            0,
            height as u32,
            pixels.as_mut_ptr() as *mut _,
            &mut bi,
            DIB_RGB_COLORS,
        );

        DeleteObject(bitmap as *mut _);
        DeleteDC(mem_dc);
        ReleaseDC(ptr::null_mut(), screen_dc);

        if result == 0 {
            return Err("Failed to get bitmap pixels".into());
        }

        Ok(CaptureResult {
            width: width as u32,
            height: height as u32,
            pixels,
        })
    }
}

/// Save capture result as BMP file
pub fn save_as_bmp(capture: &CaptureResult, path: &str) -> Result<(), String> {
    use std::io::Write;

    let pixel_data_size = (capture.width * capture.height * 4) as u32;
    let file_size = 54 + pixel_data_size; // BMP header (14) + DIB header (40) + pixels

    let mut data = Vec::with_capacity(file_size as usize);

    // BMP file header (14 bytes)
    data.write_all(b"BM").unwrap();
    data.write_all(&file_size.to_le_bytes()).unwrap();
    data.write_all(&0u16.to_le_bytes()).unwrap(); // reserved
    data.write_all(&0u16.to_le_bytes()).unwrap(); // reserved
    data.write_all(&54u32.to_le_bytes()).unwrap(); // pixel data offset

    // DIB header (40 bytes)
    data.write_all(&40u32.to_le_bytes()).unwrap();
    data.write_all(&(capture.width as i32).to_le_bytes()).unwrap();
    data.write_all(&(-(capture.height as i32)).to_le_bytes()).unwrap(); // top-down
    data.write_all(&1u16.to_le_bytes()).unwrap(); // planes
    data.write_all(&32u16.to_le_bytes()).unwrap(); // bpp
    data.write_all(&0u32.to_le_bytes()).unwrap(); // compression (none)
    data.write_all(&pixel_data_size.to_le_bytes()).unwrap();
    data.write_all(&0i32.to_le_bytes()).unwrap(); // x pixels per meter
    data.write_all(&0i32.to_le_bytes()).unwrap(); // y pixels per meter
    data.write_all(&0u32.to_le_bytes()).unwrap(); // colors used
    data.write_all(&0u32.to_le_bytes()).unwrap(); // important colors

    // Pixel data (already in BGRA)
    data.write_all(&capture.pixels).unwrap();

    std::fs::write(path, &data).map_err(|e| format!("Failed to save BMP: {}", e))
}

/// Load a BMP file and return pixel data
pub fn load_bmp(path: &str) -> Result<CaptureResult, String> {
    let data = std::fs::read(path).map_err(|e| format!("Failed to read BMP: {}", e))?;

    if data.len() < 54 || &data[0..2] != b"BM" {
        return Err("Invalid BMP file".into());
    }

    let pixel_offset = u32::from_le_bytes([data[10], data[11], data[12], data[13]]) as usize;
    let width = i32::from_le_bytes([data[18], data[19], data[20], data[21]]);
    let height = i32::from_le_bytes([data[22], data[23], data[24], data[25]]);
    let bpp = u16::from_le_bytes([data[28], data[29]]);

    if bpp != 32 {
        return Err(format!("Unsupported BMP bit depth: {} (need 32)", bpp));
    }

    let abs_height = height.unsigned_abs();
    let pixel_count = (width as usize) * (abs_height as usize) * 4;

    if data.len() < pixel_offset + pixel_count {
        return Err("BMP file too small for declared dimensions".into());
    }

    let mut pixels = data[pixel_offset..pixel_offset + pixel_count].to_vec();

    // If height is positive, rows are bottom-up — flip them
    if height > 0 {
        let row_size = (width as usize) * 4;
        let mut flipped = Vec::with_capacity(pixel_count);
        for y in (0..abs_height as usize).rev() {
            flipped.extend_from_slice(&pixels[y * row_size..(y + 1) * row_size]);
        }
        pixels = flipped;
    }

    Ok(CaptureResult {
        width: width as u32,
        height: abs_height,
        pixels,
    })
}

#[cfg(not(windows))]
pub fn capture_screen(_region: Option<ScreenRegion>) -> Result<CaptureResult, String> {
    Err("Screen capture is only supported on Windows".into())
}
