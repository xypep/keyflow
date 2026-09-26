pub mod dense;
pub mod conv2d;
pub mod activation;
pub mod dropout;
pub mod output;

use crate::nn_engine::tensor::Tensor;
use serde::{Deserialize, Serialize};

/// Every layer implements this trait for forward and backward passes
pub trait Layer: Send {
    fn name(&self) -> &str;

    /// Forward pass: compute output from input
    fn forward(&mut self, input: &Tensor, training: bool) -> Tensor;

    /// Backward pass: compute gradient w.r.t. input, update internal gradients
    fn backward(&mut self, grad_output: &Tensor) -> Tensor;

    /// Get trainable parameters (weights, biases) for optimizer
    fn params(&self) -> Vec<&Tensor> { vec![] }

    /// Get mutable trainable parameters
    fn params_mut(&mut self) -> Vec<&mut Tensor> { vec![] }

    /// Get gradients corresponding to params
    fn grads(&self) -> Vec<&Tensor> { vec![] }

    /// Reset gradients to zero
    fn zero_grad(&mut self) {}

    /// Number of trainable parameters
    fn param_count(&self) -> usize { 0 }

    /// Output size given input size (for validation)
    fn output_size(&self, input_size: usize) -> usize { input_size }
}

/// Activation function types
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum ActivationType {
    ReLU,
    Sigmoid,
    Tanh,
    Softmax,
    None,
}

impl Default for ActivationType {
    fn default() -> Self {
        ActivationType::ReLU
    }
}
