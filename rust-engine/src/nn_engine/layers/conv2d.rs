use super::{Layer, ActivationType};
use crate::nn_engine::tensor::Tensor;
use ndarray::{Array1, Array2, Array4};
use rand::Rng;

/// 2D Convolution layer for image-based input
/// Input: 4D [batch=1, channels, height, width] (stored as flattened 1D for pipeline compat)
/// Output: 4D [batch=1, filters, out_h, out_w] (flattened to 1D)
pub struct Conv2dLayer {
    pub filters: usize,
    pub in_channels: usize,
    pub kernel_size: usize,
    pub stride: usize,
    pub padding: usize,
    pub activation: ActivationType,
    // Input image dimensions (set on first forward)
    pub in_height: usize,
    pub in_width: usize,
    // Parameters: kernels shape [filters, in_channels, kernel_size, kernel_size]
    pub kernels: Tensor,
    pub bias: Tensor, // shape [filters]
    // Gradients
    grad_kernels: Tensor,
    grad_bias: Tensor,
    // Cached
    last_input_cols: Option<Array2<f32>>,  // im2col result
    last_pre_activation: Option<Array2<f32>>,
    out_height: usize,
    out_width: usize,
}

impl Conv2dLayer {
    pub fn new(
        in_channels: usize,
        filters: usize,
        kernel_size: usize,
        stride: usize,
        padding: usize,
        activation: ActivationType,
        in_height: usize,
        in_width: usize,
    ) -> Self {
        let mut rng = rand::thread_rng();
        let fan_in = in_channels * kernel_size * kernel_size;
        let fan_out = filters * kernel_size * kernel_size;
        let limit = (6.0 / (fan_in + fan_out) as f32).sqrt();

        let kernel_data: Vec<f32> = (0..filters * in_channels * kernel_size * kernel_size)
            .map(|_| rng.gen_range(-limit..limit))
            .collect();
        let kernels = Tensor::D4(
            Array4::from_shape_vec(
                (filters, in_channels, kernel_size, kernel_size),
                kernel_data,
            ).unwrap()
        );
        let bias = Tensor::zeros_1d(filters);

        let out_height = (in_height + 2 * padding - kernel_size) / stride + 1;
        let out_width = (in_width + 2 * padding - kernel_size) / stride + 1;

        let grad_kernels = Tensor::D4(Array4::zeros((filters, in_channels, kernel_size, kernel_size)));
        let grad_bias = Tensor::zeros_1d(filters);

        Self {
            filters,
            in_channels,
            kernel_size,
            stride,
            padding,
            activation,
            in_height,
            in_width,
            kernels,
            bias,
            grad_kernels,
            grad_bias,
            last_input_cols: None,
            last_pre_activation: None,
            out_height,
            out_width,
        }
    }

    /// im2col: rearrange input patches into columns for matrix multiply
    fn im2col(&self, input: &[f32]) -> Array2<f32> {
        let col_h = self.in_channels * self.kernel_size * self.kernel_size;
        let col_w = self.out_height * self.out_width;
        let mut cols = Array2::zeros((col_h, col_w));

        for out_y in 0..self.out_height {
            for out_x in 0..self.out_width {
                let col_idx = out_y * self.out_width + out_x;
                let mut row_idx = 0;
                for c in 0..self.in_channels {
                    for ky in 0..self.kernel_size {
                        for kx in 0..self.kernel_size {
                            let iy = (out_y * self.stride + ky) as isize - self.padding as isize;
                            let ix = (out_x * self.stride + kx) as isize - self.padding as isize;
                            if iy >= 0 && iy < self.in_height as isize
                                && ix >= 0 && ix < self.in_width as isize
                            {
                                let flat_idx = c * self.in_height * self.in_width
                                    + iy as usize * self.in_width
                                    + ix as usize;
                                cols[[row_idx, col_idx]] = input[flat_idx];
                            }
                            row_idx += 1;
                        }
                    }
                }
            }
        }
        cols
    }

    fn apply_activation_arr(&self, z: &Array2<f32>) -> Array2<f32> {
        match self.activation {
            ActivationType::ReLU => z.mapv(|v| v.max(0.0)),
            ActivationType::Sigmoid => z.mapv(|v| 1.0 / (1.0 + (-v).exp())),
            ActivationType::Tanh => z.mapv(|v| v.tanh()),
            ActivationType::None | ActivationType::Softmax => z.clone(),
        }
    }
}

impl Layer for Conv2dLayer {
    fn name(&self) -> &str { "ConvLayer" }

    fn forward(&mut self, input: &Tensor, _training: bool) -> Tensor {
        let x = input.as_1d();

        // im2col
        let cols = self.im2col(x.as_slice().unwrap());

        // Reshape kernels to [filters, in_channels * kernel_size * kernel_size]
        let k = self.kernels.as_4d();
        let k_flat: Vec<f32> = k.iter().cloned().collect();
        let k_2d = Array2::from_shape_vec(
            (self.filters, self.in_channels * self.kernel_size * self.kernel_size),
            k_flat,
        ).unwrap();

        // output = k_2d @ cols + bias (broadcast)
        let mut z = k_2d.dot(&cols);
        let bias = self.bias.as_1d();
        for f in 0..self.filters {
            for j in 0..z.ncols() {
                z[[f, j]] += bias[f];
            }
        }

        self.last_input_cols = Some(cols);
        self.last_pre_activation = Some(z.clone());

        let activated = self.apply_activation_arr(&z);

        // Flatten output to 1D: [filters * out_h * out_w]
        let flat: Vec<f32> = activated.iter().cloned().collect();
        Tensor::D1(Array1::from_vec(flat))
    }

    fn backward(&mut self, grad_output: &Tensor) -> Tensor {
        let grad_flat = grad_output.as_1d();

        // Reshape grad to [filters, out_h * out_w]
        let grad_2d = Array2::from_shape_vec(
            (self.filters, self.out_height * self.out_width),
            grad_flat.to_vec(),
        ).unwrap();

        // Activation derivative
        let z = self.last_pre_activation.as_ref().unwrap();
        let local_grad = match self.activation {
            ActivationType::ReLU => {
                let mask = z.mapv(|v| if v > 0.0 { 1.0 } else { 0.0 });
                &grad_2d * &mask
            }
            ActivationType::Sigmoid => {
                let sig = z.mapv(|v| 1.0 / (1.0 + (-v).exp()));
                let deriv = sig.mapv(|v| v * (1.0 - v));
                &grad_2d * &deriv
            }
            ActivationType::Tanh => {
                let t = z.mapv(|v| v.tanh());
                let deriv = t.mapv(|v| 1.0 - v * v);
                &grad_2d * &deriv
            }
            _ => grad_2d.clone(),
        };

        let cols = self.last_input_cols.as_ref().unwrap();

        // Gradient w.r.t. kernels: local_grad @ cols^T
        let dk = local_grad.dot(&cols.t());
        // Reshape dk to [filters, in_channels, kernel_size, kernel_size]
        let dk_4d = Array4::from_shape_vec(
            (self.filters, self.in_channels, self.kernel_size, self.kernel_size),
            dk.iter().cloned().collect(),
        ).unwrap();
        *self.grad_kernels.as_4d_mut() += &dk_4d;

        // Gradient w.r.t. bias: sum over spatial dims
        let db: Vec<f32> = (0..self.filters)
            .map(|f| local_grad.row(f).sum())
            .collect();
        *self.grad_bias.as_1d_mut() += &Array1::from_vec(db);

        // Gradient w.r.t. input: k_2d^T @ local_grad, then col2im
        let k = self.kernels.as_4d();
        let k_flat: Vec<f32> = k.iter().cloned().collect();
        let k_2d = Array2::from_shape_vec(
            (self.filters, self.in_channels * self.kernel_size * self.kernel_size),
            k_flat,
        ).unwrap();
        let grad_cols = k_2d.t().dot(&local_grad);

        // col2im (accumulate gradients back to input positions)
        let input_size = self.in_channels * self.in_height * self.in_width;
        let mut grad_input = vec![0.0f32; input_size];
        for out_y in 0..self.out_height {
            for out_x in 0..self.out_width {
                let col_idx = out_y * self.out_width + out_x;
                let mut row_idx = 0;
                for c in 0..self.in_channels {
                    for ky in 0..self.kernel_size {
                        for kx in 0..self.kernel_size {
                            let iy = (out_y * self.stride + ky) as isize - self.padding as isize;
                            let ix = (out_x * self.stride + kx) as isize - self.padding as isize;
                            if iy >= 0 && iy < self.in_height as isize
                                && ix >= 0 && ix < self.in_width as isize
                            {
                                let flat_idx = c * self.in_height * self.in_width
                                    + iy as usize * self.in_width
                                    + ix as usize;
                                grad_input[flat_idx] += grad_cols[[row_idx, col_idx]];
                            }
                            row_idx += 1;
                        }
                    }
                }
            }
        }

        Tensor::D1(Array1::from_vec(grad_input))
    }

    fn params(&self) -> Vec<&Tensor> {
        vec![&self.kernels, &self.bias]
    }

    fn params_mut(&mut self) -> Vec<&mut Tensor> {
        vec![&mut self.kernels, &mut self.bias]
    }

    fn grads(&self) -> Vec<&Tensor> {
        vec![&self.grad_kernels, &self.grad_bias]
    }

    fn zero_grad(&mut self) {
        self.grad_kernels = Tensor::D4(Array4::zeros((
            self.filters, self.in_channels, self.kernel_size, self.kernel_size,
        )));
        self.grad_bias = Tensor::zeros_1d(self.filters);
    }

    fn param_count(&self) -> usize {
        self.filters * self.in_channels * self.kernel_size * self.kernel_size + self.filters
    }

    fn output_size(&self, _input_size: usize) -> usize {
        self.filters * self.out_height * self.out_width
    }
}

impl Conv2dLayer {
    /// Helper to get a mutable reference to the 4D gradient array
    fn as_4d_mut(tensor: &mut Tensor) -> &mut Array4<f32> {
        match tensor {
            Tensor::D4(a) => a,
            _ => panic!("Expected 4D tensor"),
        }
    }
}

// Add as_4d_mut to Tensor
impl Tensor {
    pub fn as_4d_mut(&mut self) -> &mut Array4<f32> {
        match self {
            Tensor::D4(a) => a,
            _ => panic!("Tensor is not 4D"),
        }
    }
}
