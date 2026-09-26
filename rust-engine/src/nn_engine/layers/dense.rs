use super::{Layer, ActivationType};
use crate::nn_engine::tensor::Tensor;
use ndarray::Array1;

/// Fully connected (dense) layer with optional built-in activation
pub struct DenseLayer {
    pub neurons: usize,
    pub activation: ActivationType,
    // Parameters
    pub weights: Tensor,  // shape: [input_size, neurons]
    pub bias: Tensor,     // shape: [neurons]
    // Gradients
    grad_weights: Tensor,
    grad_bias: Tensor,
    // Cached for backward pass
    last_input: Option<Tensor>,
    last_pre_activation: Option<Tensor>,
    input_size: usize,
}

impl DenseLayer {
    pub fn new(input_size: usize, neurons: usize, activation: ActivationType) -> Self {
        let weights = if activation == ActivationType::ReLU {
            Tensor::he_2d(input_size, neurons)
        } else {
            Tensor::xavier_2d(input_size, neurons)
        };
        let bias = Tensor::zeros_1d(neurons);
        let grad_weights = Tensor::zeros_2d(input_size, neurons);
        let grad_bias = Tensor::zeros_1d(neurons);

        Self {
            neurons,
            activation,
            weights,
            bias,
            grad_weights,
            grad_bias,
            last_input: None,
            last_pre_activation: None,
            input_size,
        }
    }

    fn apply_activation(&self, z: &Array1<f32>) -> Array1<f32> {
        match self.activation {
            ActivationType::ReLU => z.mapv(|v| v.max(0.0)),
            ActivationType::Sigmoid => z.mapv(|v| 1.0 / (1.0 + (-v).exp())),
            ActivationType::Tanh => z.mapv(|v| v.tanh()),
            ActivationType::Softmax => {
                let max = z.iter().cloned().fold(f32::NEG_INFINITY, f32::max);
                let exp = z.mapv(|v| (v - max).exp());
                let sum = exp.sum();
                exp / sum
            }
            ActivationType::None => z.clone(),
        }
    }

    fn activation_derivative(&self, z: &Array1<f32>, output: &Array1<f32>) -> Array1<f32> {
        match self.activation {
            ActivationType::ReLU => z.mapv(|v| if v > 0.0 { 1.0 } else { 0.0 }),
            ActivationType::Sigmoid => output.mapv(|v| v * (1.0 - v)),
            ActivationType::Tanh => output.mapv(|v| 1.0 - v * v),
            ActivationType::Softmax | ActivationType::None => Array1::ones(z.len()),
        }
    }
}

impl Layer for DenseLayer {
    fn name(&self) -> &str { "DenseLayer" }

    fn forward(&mut self, input: &Tensor, _training: bool) -> Tensor {
        let x = input.as_1d();
        let w = self.weights.as_2d();
        let b = self.bias.as_1d();

        // z = x @ W + b
        let z = x.dot(w) + b;

        self.last_input = Some(input.clone());
        self.last_pre_activation = Some(Tensor::D1(z.clone()));

        // Apply activation
        let output = self.apply_activation(&z);
        Tensor::D1(output)
    }

    fn backward(&mut self, grad_output: &Tensor) -> Tensor {
        let grad_out = grad_output.as_1d();
        let z = self.last_pre_activation.as_ref().unwrap().as_1d();
        let input = self.last_input.as_ref().unwrap().as_1d();
        let w = self.weights.as_2d();

        // For softmax, we pass the gradient through directly (used with cross-entropy)
        let local_grad = if self.activation == ActivationType::Softmax {
            grad_out.clone()
        } else {
            // Compute activation derivative for the pre-activation values
            let output = self.apply_activation(z);
            let act_deriv = self.activation_derivative(z, &output);
            grad_out * &act_deriv
        };

        // Gradient w.r.t. weights: outer product of input and local_grad
        let input_2d = input.clone().insert_axis(ndarray::Axis(1)); // [input_size, 1]
        let grad_2d = local_grad.clone().insert_axis(ndarray::Axis(0)); // [1, neurons]
        let dw = input_2d.dot(&grad_2d);

        // Accumulate gradients
        *self.grad_weights.as_2d_mut() += &dw;
        *self.grad_bias.as_1d_mut() += &local_grad;

        // Gradient w.r.t. input: local_grad @ W^T
        let grad_input = local_grad.dot(&w.t());
        Tensor::D1(grad_input)
    }

    fn params(&self) -> Vec<&Tensor> {
        vec![&self.weights, &self.bias]
    }

    fn params_mut(&mut self) -> Vec<&mut Tensor> {
        vec![&mut self.weights, &mut self.bias]
    }

    fn grads(&self) -> Vec<&Tensor> {
        vec![&self.grad_weights, &self.grad_bias]
    }

    fn zero_grad(&mut self) {
        self.grad_weights = Tensor::zeros_2d(self.input_size, self.neurons);
        self.grad_bias = Tensor::zeros_1d(self.neurons);
    }

    fn param_count(&self) -> usize {
        self.input_size * self.neurons + self.neurons
    }

    fn output_size(&self, _input_size: usize) -> usize {
        self.neurons
    }
}
