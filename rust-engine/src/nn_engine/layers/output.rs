use super::{Layer, ActivationType};
use super::dense::DenseLayer;
use crate::nn_engine::tensor::Tensor;

/// Output layer — a dense layer that maps to action space size.
/// Thin wrapper around DenseLayer with semantic meaning.
pub struct OutputLayer {
    inner: DenseLayer,
}

impl OutputLayer {
    pub fn new(input_size: usize, action_size: usize, activation: ActivationType) -> Self {
        Self {
            inner: DenseLayer::new(input_size, action_size, activation),
        }
    }

    pub fn action_size(&self) -> usize {
        self.inner.neurons
    }
}

impl Layer for OutputLayer {
    fn name(&self) -> &str { "OutputLayer" }

    fn forward(&mut self, input: &Tensor, training: bool) -> Tensor {
        self.inner.forward(input, training)
    }

    fn backward(&mut self, grad_output: &Tensor) -> Tensor {
        self.inner.backward(grad_output)
    }

    fn params(&self) -> Vec<&Tensor> { self.inner.params() }
    fn params_mut(&mut self) -> Vec<&mut Tensor> { self.inner.params_mut() }
    fn grads(&self) -> Vec<&Tensor> { self.inner.grads() }
    fn zero_grad(&mut self) { self.inner.zero_grad() }
    fn param_count(&self) -> usize { self.inner.param_count() }
    fn output_size(&self, _input_size: usize) -> usize { self.inner.neurons }
}
