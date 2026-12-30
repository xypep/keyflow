use ndarray::{Array1, Array2, Array4, Axis};
use rand::Rng;
use serde::{Deserialize, Serialize};

/// Tensor wraps ndarray types used throughout the NN engine.
/// We keep it simple: 1D for dense layer I/O, 2D for weight matrices, 4D for conv.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum Tensor {
    D1(Array1<f32>),
    D2(Array2<f32>),
    D4(Array4<f32>),
}

impl Tensor {
    /// Create a 1D tensor of zeros
    pub fn zeros_1d(size: usize) -> Self {
        Tensor::D1(Array1::zeros(size))
    }

    /// Create a 2D tensor of zeros
    pub fn zeros_2d(rows: usize, cols: usize) -> Self {
        Tensor::D2(Array2::zeros((rows, cols)))
    }

    /// Xavier/Glorot uniform initialization for a weight matrix
    pub fn xavier_2d(rows: usize, cols: usize) -> Self {
        let mut rng = rand::thread_rng();
        let limit = (6.0 / (rows + cols) as f32).sqrt();
        let data: Vec<f32> = (0..rows * cols)
            .map(|_| rng.gen_range(-limit..limit))
            .collect();
        Tensor::D2(Array2::from_shape_vec((rows, cols), data).unwrap())
    }

    /// He initialization for ReLU layers
    pub fn he_2d(rows: usize, cols: usize) -> Self {
        let mut rng = rand::thread_rng();
        let std_dev = (2.0 / rows as f32).sqrt();
        let data: Vec<f32> = (0..rows * cols)
            .map(|_| rng.gen::<f32>() * std_dev * 2.0 - std_dev)
            .collect();
        Tensor::D2(Array2::from_shape_vec((rows, cols), data).unwrap())
    }

    /// Get as 1D array ref
    pub fn as_1d(&self) -> &Array1<f32> {
        match self {
            Tensor::D1(a) => a,
            _ => panic!("Tensor is not 1D"),
        }
    }

    /// Get as mutable 1D array ref
    pub fn as_1d_mut(&mut self) -> &mut Array1<f32> {
        match self {
            Tensor::D1(a) => a,
            _ => panic!("Tensor is not 1D"),
        }
    }

    /// Get as 2D array ref
    pub fn as_2d(&self) -> &Array2<f32> {
        match self {
            Tensor::D2(a) => a,
            _ => panic!("Tensor is not 2D"),
        }
    }

    /// Get as mutable 2D array ref
    pub fn as_2d_mut(&mut self) -> &mut Array2<f32> {
        match self {
            Tensor::D2(a) => a,
            _ => panic!("Tensor is not 2D"),
        }
    }

    /// Get as 4D array ref
    pub fn as_4d(&self) -> &Array4<f32> {
        match self {
            Tensor::D4(a) => a,
            _ => panic!("Tensor is not 4D"),
        }
    }

    /// Total number of elements
    pub fn len(&self) -> usize {
        match self {
            Tensor::D1(a) => a.len(),
            Tensor::D2(a) => a.len(),
            Tensor::D4(a) => a.len(),
        }
    }

    /// Shape as a vec
    pub fn shape(&self) -> Vec<usize> {
        match self {
            Tensor::D1(a) => a.shape().to_vec(),
            Tensor::D2(a) => a.shape().to_vec(),
            Tensor::D4(a) => a.shape().to_vec(),
        }
    }

    /// Flatten any tensor to 1D
    pub fn flatten(&self) -> Tensor {
        match self {
            Tensor::D1(a) => Tensor::D1(a.clone()),
            Tensor::D2(a) => {
                let flat: Vec<f32> = a.iter().cloned().collect();
                Tensor::D1(Array1::from_vec(flat))
            }
            Tensor::D4(a) => {
                let flat: Vec<f32> = a.iter().cloned().collect();
                Tensor::D1(Array1::from_vec(flat))
            }
        }
    }

    /// Raw f32 data as a slice
    pub fn as_slice(&self) -> &[f32] {
        match self {
            Tensor::D1(a) => a.as_slice().unwrap(),
            Tensor::D2(a) => a.as_slice().unwrap(),
            Tensor::D4(a) => a.as_slice().unwrap(),
        }
    }
}

/// Image processing utilities for the observation pipeline
pub fn bgra_to_grayscale(pixels: &[u8], width: u32, height: u32) -> Array2<f32> {
    let mut gray = Array2::zeros((height as usize, width as usize));
    for y in 0..height as usize {
        for x in 0..width as usize {
            let idx = (y * width as usize + x) * 4;
            let b = pixels[idx] as f32;
            let g = pixels[idx + 1] as f32;
            let r = pixels[idx + 2] as f32;
            // Standard luminance formula
            gray[[y, x]] = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0;
        }
    }
    gray
}

/// Resize a 2D grayscale image using bilinear interpolation
pub fn resize_2d(input: &Array2<f32>, new_h: usize, new_w: usize) -> Array2<f32> {
    let (old_h, old_w) = input.dim();
    let mut output = Array2::zeros((new_h, new_w));

    let y_ratio = old_h as f32 / new_h as f32;
    let x_ratio = old_w as f32 / new_w as f32;

    for y in 0..new_h {
        for x in 0..new_w {
            let src_y = y as f32 * y_ratio;
            let src_x = x as f32 * x_ratio;

            let y0 = src_y.floor() as usize;
            let x0 = src_x.floor() as usize;
            let y1 = (y0 + 1).min(old_h - 1);
            let x1 = (x0 + 1).min(old_w - 1);

            let fy = src_y - y0 as f32;
            let fx = src_x - x0 as f32;

            let val = input[[y0, x0]] * (1.0 - fy) * (1.0 - fx)
                + input[[y1, x0]] * fy * (1.0 - fx)
                + input[[y0, x1]] * (1.0 - fy) * fx
                + input[[y1, x1]] * fy * fx;

            output[[y, x]] = val;
        }
    }
    output
}

/// Normalize values to [0, 1] range
pub fn normalize_01(input: &Array1<f32>) -> Array1<f32> {
    let min = input.iter().cloned().fold(f32::INFINITY, f32::min);
    let max = input.iter().cloned().fold(f32::NEG_INFINITY, f32::max);
    let range = max - min;
    if range < 1e-8 {
        return Array1::zeros(input.len());
    }
    input.mapv(|v| (v - min) / range)
}

/// Normalize values to [-1, 1] range
pub fn normalize_neg1_1(input: &Array1<f32>) -> Array1<f32> {
    let min = input.iter().cloned().fold(f32::INFINITY, f32::min);
    let max = input.iter().cloned().fold(f32::NEG_INFINITY, f32::max);
    let range = max - min;
    if range < 1e-8 {
        return Array1::zeros(input.len());
    }
    input.mapv(|v| 2.0 * (v - min) / range - 1.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use ndarray::{array, Array};

    #[test]
    fn shapes_and_lengths() {
        let t = Tensor::zeros_2d(2, 3);
        assert_eq!((t.shape(), t.len()), (vec![2, 3], 6));
        assert!(t.as_slice().iter().all(|v| *v == 0.0));
        assert_eq!(Tensor::zeros_1d(4).shape(), [4]);
        let t4 = Tensor::D4(Array::from_shape_fn((1, 2, 2, 2), |(_, c, y, x)| (c * 4 + y * 2 + x) as f32));
        assert_eq!(t4.flatten().as_slice(), [0.0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0]);
        assert_eq!(Tensor::D2(array![[1.0, 2.0], [3.0, 4.0]]).flatten().as_slice(), [1.0, 2.0, 3.0, 4.0]);
    }

    #[test]
    #[should_panic(expected = "not 1D")]
    fn wrong_dimension_panics() {
        Tensor::zeros_2d(1, 1).as_1d();
    }

    #[test]
    fn initial_weights_stay_in_range_and_differ() {
        for (tensor, limit) in [
            (Tensor::xavier_2d(50, 30), (6.0f32 / 80.0).sqrt()),
            (Tensor::he_2d(50, 30), (2.0f32 / 50.0).sqrt()),
        ] {
            let values = tensor.as_slice();
            assert!(values.iter().all(|v| v.abs() <= limit));
            let mean = values.iter().sum::<f32>() / values.len() as f32;
            assert!(mean.abs() < limit / 5.0, "mean {mean}");
            assert!(values.iter().any(|v| *v != values[0]));
        }
    }

    #[test]
    fn grayscale_uses_bgra_order() {
        let blue_green_red_white = [255, 0, 0, 0, 0, 255, 0, 0, 0, 0, 255, 0, 255, 255, 255, 0];
        let gray = bgra_to_grayscale(&blue_green_red_white, 2, 2);
        for (value, expected) in gray.iter().zip([0.114, 0.587, 0.299, 1.0]) {
            assert!((value - expected).abs() < 1e-5);
        }
    }

    #[test]
    fn resize() {
        let image = array![[0.0, 1.0], [2.0, 3.0]];
        assert_eq!(resize_2d(&image, 2, 2), image);
        assert_eq!(resize_2d(&image, 1, 1), array![[0.0]]);
        let large = resize_2d(&image, 4, 4);
        assert_eq!(large.row(0).to_vec(), [0.0, 0.5, 1.0, 1.0]);
        assert_eq!(large.column(0).to_vec(), [0.0, 1.0, 2.0, 2.0]);
    }

    #[test]
    fn normalizing() {
        let v = array![2.0, 4.0, 6.0];
        assert_eq!(normalize_01(&v), array![0.0, 0.5, 1.0]);
        assert_eq!(normalize_neg1_1(&v), array![-1.0, 0.0, 1.0]);
        assert_eq!(normalize_01(&array![5.0, 5.0]), array![0.0, 0.0]);
    }
}
