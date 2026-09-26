use super::{Layer, ActivationType};
use crate::nn_engine::tensor::Tensor;
use ndarray::Array1;

/// Standalone activation layer (when not using DenseLayer's built-in activation)
pub struct ActivationLayer {
    pub activation: ActivationType,
    last_input: Option<Tensor>,
    last_output: Option<Tensor>,
}

impl ActivationLayer {
    pub fn new(activation: ActivationType) -> Self {
        Self {
            activation,
            last_input: None,
            last_output: None,
        }
    }
}

impl Layer for ActivationLayer {
    fn name(&self) -> &str { "ActivationFn" }

    fn forward(&mut self, input: &Tensor, _training: bool) -> Tensor {
        let x = input.as_1d();
        let output = match self.activation {
            ActivationType::ReLU => x.mapv(|v| v.max(0.0)),
            ActivationType::Sigmoid => x.mapv(|v| 1.0 / (1.0 + (-v).exp())),
            ActivationType::Tanh => x.mapv(|v| v.tanh()),
            ActivationType::Softmax => {
                let max = x.iter().cloned().fold(f32::NEG_INFINITY, f32::max);
                let exp = x.mapv(|v| (v - max).exp());
                let sum = exp.sum();
                exp / sum
            }
            ActivationType::None => x.clone(),
        };
        self.last_input = Some(input.clone());
        self.last_output = Some(Tensor::D1(output.clone()));
        Tensor::D1(output)
    }

    fn backward(&mut self, grad_output: &Tensor) -> Tensor {
        let grad = grad_output.as_1d();
        let x = self.last_input.as_ref().unwrap().as_1d();
        let out = self.last_output.as_ref().unwrap().as_1d();

        let grad_input = match self.activation {
            ActivationType::ReLU => {
                let mask = x.mapv(|v| if v > 0.0 { 1.0 } else { 0.0 });
                grad * &mask
            }
            ActivationType::Sigmoid => {
                let deriv = out.mapv(|v| v * (1.0 - v));
                grad * &deriv
            }
            ActivationType::Tanh => {
                let deriv = out.mapv(|v| 1.0 - v * v);
                grad * &deriv
            }
            ActivationType::Softmax => {
                // For softmax + cross-entropy, gradient passes through
                grad.clone()
            }
            ActivationType::None => grad.clone(),
        };
        Tensor::D1(grad_input)
    }
}
