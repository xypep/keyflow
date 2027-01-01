use super::screen_capture::{CaptureResult, ScreenRegion, capture_screen, load_bmp};

/// Result of an image match
#[derive(Debug)]
pub struct MatchResult {
    pub x: i32,
    pub y: i32,
    /// Size of the template
    pub width: i32,
    pub height: i32,
    pub confidence: f64,
    pub found: bool,
}

/// Find a template image on the screen using the sum of absolute differences (SAD).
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

    let (width, height) = (template.width as i32, template.height as i32);
    if template.width > screen.width || template.height > screen.height {
        return Ok(MatchResult {
            x: 0,
            y: 0,
            width,
            height,
            confidence: 0.0,
            found: false,
        });
    }

    // Differences become a confidence from 0 to 1
    let max_possible_diff = 255.0 * 3.0; // max per-pixel diff across RGB
    let limit = (1.0 - threshold).clamp(0.0, 1.0) * max_possible_diff;
    let (best_x, best_y, best_score) = best_match(&screen, &template, limit)?;
    let confidence = 1.0 - (best_score / max_possible_diff);

    let offset_x = search_region.as_ref().map(|r| r.x).unwrap_or(0);
    let offset_y = search_region.as_ref().map(|r| r.y).unwrap_or(0);

    Ok(MatchResult {
        x: best_x as i32 + offset_x,
        y: best_y as i32 + offset_y,
        width,
        height,
        confidence,
        found: confidence >= threshold,
    })
}

/// How many points of the template decide whether a place is worth a closer look
const SAMPLES: usize = 64;

/// The place where the template differs the least, with the average difference
/// per pixel. If no place is within `limit` the difference is an estimate.
fn best_match(screen: &CaptureResult, template: &CaptureResult, limit: f64) -> Result<(u32, u32, f64), String> {
    let (sw, tw) = (screen.width as usize, template.width as usize);
    let count = tw * template.height as usize;
    let difference = |at: usize, pixel: usize| -> u64 {
        let s = &screen.pixels[(at + pixel / tw * sw + pixel % tw) * 4..][..3];
        let t = &template.pixels[pixel * 4..][..3];
        s.iter().zip(t).map(|(a, b)| a.abs_diff(*b) as u64).sum()
    };
    // Spread over the template. The step has no common factor with the usual
    // widths, so the points do not end up in a few columns.
    let samples: Vec<usize> = (0..SAMPLES.min(count)).map(|i| i * count / SAMPLES.min(count)).map(|p| (p + p / tw * 7) % count).collect();
    // A match can be worse at these points than on average, but not by much
    let sample_limit = (limit * 2.0 + 15.0) * samples.len() as f64;

    let (mut best, mut estimate) = ((0, 0, f64::MAX), (0, 0, f64::MAX));
    for y in 0..=screen.height - template.height {
        // This takes a while on a large screen
        if crate::cancel::is_cancelled() {
            return Err(crate::cancel::CANCELLED.to_string());
        }
        for x in 0..=screen.width - template.width {
            let at = y as usize * sw + x as usize;
            let sampled: u64 = samples.iter().map(|p| difference(at, *p)).sum();
            let average = sampled as f64 / samples.len() as f64;
            if average < estimate.2 {
                estimate = (x, y, average);
            }
            if sampled as f64 > sample_limit {
                continue;
            }
            // Stop as soon as it cannot become the best one
            let most = best.2.min(limit) * count as f64;
            let mut sum = 0;
            let fits = (0..count).step_by(tw).all(|row| {
                sum += (row..row + tw).map(|p| difference(at, p)).sum::<u64>();
                sum as f64 <= most
            });
            if fits && (sum as f64) < best.2 * count as f64 {
                best = (x, y, sum as f64 / count as f64);
            }
        }
    }
    Ok(if best.2 < f64::MAX { best } else { (estimate.0, estimate.1, estimate.2.max(limit + 0.01)) })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picture(width: u32, height: u32, color: impl Fn(u32, u32) -> u8) -> CaptureResult {
        let pixels = (0..height).flat_map(|y| (0..width).map(move |x| (x, y))).flat_map(|(x, y)| [color(x, y); 4]).collect();
        CaptureResult { width, height, pixels }
    }

    #[test]
    fn finds_the_best_place() {
        let pattern = |x: u32, y: u32| ((x * 37 + y * 91) % 251) as u8;
        let template = picture(12, 9, pattern);
        let screen = |change: u8| picture(200, 120, move |x, y| {
            if (150..162).contains(&x) && (70..79).contains(&y) { pattern(x - 150, y - 70).saturating_add(change) } else { ((x / 10 + y / 10) % 2 * 200) as u8 }
        });
        let found = best_match(&screen(0), &template, 76.0).unwrap();
        assert_eq!(found, (150, 70, 0.0));
        // Slightly different colors still match
        let found = best_match(&screen(4), &template, 76.0).unwrap();
        assert!((found.0, found.1) == (150, 70) && found.2 > 0.0 && found.2 <= 12.0, "{found:?}");
        // Not there: worse than the limit
        assert!(best_match(&picture(200, 120, |_, _| 0), &template, 10.0).unwrap().2 > 10.0);
    }
}
