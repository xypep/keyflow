use super::screen_capture::{CaptureResult, ScreenRegion, capture_screen, load_bmp};

/// Result of an image match
#[derive(Debug)]
pub struct MatchResult {
    pub x: i32,
    pub y: i32,
    pub confidence: f64,
    pub found: bool,
}

/// Find a template image on the screen using normalized cross-correlation (NCC).
/// Returns the best match position and confidence score.
pub fn find_image_on_screen(
    template_path: &str,
    threshold: f64,
    search_region: Option<ScreenRegion>,
) -> Result<MatchResult, String> {
    // Load template
    let template = load_bmp(template_path)?;

    // Capture screen region
    let screen = capture_screen(search_region.clone())?;

    if template.width > screen.width || template.height > screen.height {
        return Ok(MatchResult {
            x: 0,
            y: 0,
            confidence: 0.0,
            found: false,
        });
    }

    // Perform template matching (simple SAD — Sum of Absolute Differences)
    let (best_x, best_y, best_score) = template_match_sad(&screen, &template);

    // Convert SAD score to a 0.0-1.0 confidence (inverted, normalized)
    let max_possible_diff = 255.0 * 3.0; // max per-pixel diff across RGB
    let confidence = 1.0 - (best_score / max_possible_diff);

    let offset_x = search_region.as_ref().map(|r| r.x).unwrap_or(0);
    let offset_y = search_region.as_ref().map(|r| r.y).unwrap_or(0);

    Ok(MatchResult {
        x: best_x as i32 + offset_x,
        y: best_y as i32 + offset_y,
        confidence,
        found: confidence >= threshold,
    })
}

/// Simple Sum of Absolute Differences template matching.
/// Returns (x, y, average_sad_per_pixel).
fn template_match_sad(
    screen: &CaptureResult,
    template: &CaptureResult,
) -> (u32, u32, f64) {
    let sw = screen.width as usize;
    let tw = template.width as usize;
    let th = template.height as usize;

    let search_w = screen.width - template.width + 1;
    let search_h = screen.height - template.height + 1;

    let mut best_x = 0u32;
    let mut best_y = 0u32;
    let mut best_sad = f64::MAX;

    let t_pixels = template.width * template.height;

    for sy in 0..search_h {
        for sx in 0..search_w {
            let mut sad: u64 = 0;
            let mut early_exit = false;

            for ty in 0..th {
                for tx in 0..tw {
                    let si = ((sy as usize + ty) * sw + sx as usize + tx) * 4;
                    let ti = (ty * tw + tx) * 4;

                    // Compare BGR (skip alpha)
                    let db = (screen.pixels[si] as i32 - template.pixels[ti] as i32).unsigned_abs();
                    let dg = (screen.pixels[si + 1] as i32 - template.pixels[ti + 1] as i32).unsigned_abs();
                    let dr = (screen.pixels[si + 2] as i32 - template.pixels[ti + 2] as i32).unsigned_abs();

                    sad += (db + dg + dr) as u64;
                }

                // Early exit if already worse than best
                if sad as f64 / t_pixels as f64 > best_sad {
                    early_exit = true;
                    break;
                }
            }

            if !early_exit {
                let avg_sad = sad as f64 / t_pixels as f64;
                if avg_sad < best_sad {
                    best_sad = avg_sad;
                    best_x = sx;
                    best_y = sy;
                }
            }
        }
    }

    (best_x, best_y, best_sad)
}
