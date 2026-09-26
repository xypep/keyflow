use crate::windows::screen_capture::{ScreenRegion, capture_screen};
use crate::windows::ocr::ocr_screen_region;
use crate::nn_engine::tensor::{bgra_to_grayscale, resize_2d};
use ndarray::{Array1, Array2};

/// Capture a screen region and return raw BGRA pixels
pub fn capture_region(x: i32, y: i32, w: i32, h: i32) -> Result<(Vec<u8>, u32, u32), String> {
    let region = ScreenRegion { x, y, width: w, height: h };
    let result = capture_screen(Some(region))?;
    Ok((result.pixels, result.width, result.height))
}

/// Capture, convert to grayscale, resize, and flatten to 1D
pub fn capture_preprocessed(
    x: i32, y: i32, w: i32, h: i32,
    target_w: usize, target_h: usize,
) -> Result<Array1<f32>, String> {
    let (pixels, width, height) = capture_region(x, y, w, h)?;
    let gray = bgra_to_grayscale(&pixels, width, height);
    let resized = resize_2d(&gray, target_h, target_w);
    // Flatten
    let flat: Vec<f32> = resized.iter().cloned().collect();
    Ok(Array1::from_vec(flat))
}

/// Read text from a screen region using OCR, extract a number
pub fn ocr_read_number(x: i32, y: i32, w: i32, h: i32) -> Result<f32, String> {
    let region = ScreenRegion { x, y, width: w, height: h };
    let text = ocr_screen_region(Some(region), "en")?;

    // Extract the first number found in the text
    let cleaned: String = text.chars()
        .filter(|c| c.is_ascii_digit() || *c == '.' || *c == '-' || *c == ',')
        .collect();
    let cleaned = cleaned.replace(',', "");

    cleaned.parse::<f32>()
        .map_err(|_| format!("Could not parse number from OCR text: '{}'", text))
}

/// Read raw text from a screen region
pub fn ocr_read_text(x: i32, y: i32, w: i32, h: i32) -> Result<String, String> {
    let region = ScreenRegion { x, y, width: w, height: h };
    ocr_screen_region(Some(region), "en")
}

/// Sample specific pixel RGB values
pub fn sample_pixels(coordinates: &[(i32, i32)]) -> Result<Vec<[f32; 3]>, String> {
    if coordinates.is_empty() {
        return Ok(vec![]);
    }

    // Find bounding box
    let min_x = coordinates.iter().map(|c| c.0).min().unwrap();
    let min_y = coordinates.iter().map(|c| c.1).min().unwrap();
    let max_x = coordinates.iter().map(|c| c.0).max().unwrap();
    let max_y = coordinates.iter().map(|c| c.1).max().unwrap();

    let w = (max_x - min_x + 1).max(1);
    let h = (max_y - min_y + 1).max(1);

    let (pixels, width, height) = capture_region(min_x, min_y, w, h)?;

    let mut results = Vec::with_capacity(coordinates.len());
    for &(cx, cy) in coordinates {
        let lx = (cx - min_x) as usize;
        let ly = (cy - min_y) as usize;
        if lx < width as usize && ly < height as usize {
            let idx = (ly * width as usize + lx) * 4;
            let b = pixels[idx] as f32 / 255.0;
            let g = pixels[idx + 1] as f32 / 255.0;
            let r = pixels[idx + 2] as f32 / 255.0;
            results.push([r, g, b]);
        } else {
            results.push([0.0, 0.0, 0.0]);
        }
    }
    Ok(results)
}
