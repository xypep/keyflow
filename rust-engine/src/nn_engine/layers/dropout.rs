use super::Layer;
use crate::nn_engine::tensor::Tensor;
use ndarray::Array1;
use rand::Rng;

/// Dropout layer — randomly zeros neurons during training
pub struct DropoutLayer {
    pub rate: f32,
    mask: Option<Array1<f32>>,
}

impl DropoutLayer {
    pub fn new(rate: f32) -> Self {
        Self {
            rate: rate.clamp(0.0, 1.0),
            mask: None,
        }
    }
}

impl Layer for DropoutLayer {
    fn name(&self) -> &str { "DropoutLayer" }

    fn forward(&mut self, input: &Tensor, training: bool) -> Tensor {
        let x = input.as_1d();
        if !training || self.rate < 1e-6 {
            self.mask = None;
            return input.clone();
        }

        let mut rng = rand::thread_rng();
        let scale = 1.0 / (1.0 - self.rate);
        let mask: Array1<f32> = Array1::from_iter(
            (0..x.len()).map(|_| {
                if rng.gen::<f32>() > self.rate { scale } else { 0.0 }
            })
        );
        let output = x * &mask;
        self.mask = Some(mask);
        Tensor::D1(output)
    }

    fn backward(&mut self, grad_output: &Tensor) -> Tensor {
        let grad = grad_output.as_1d();
        match &self.mask {
            Some(mask) => Tensor::D1(grad * mask),
            None => grad_output.clone(),
        }
    }
}
