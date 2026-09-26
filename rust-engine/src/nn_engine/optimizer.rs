use crate::nn_engine::tensor::Tensor;
use crate::nn_engine::layers::Layer;
use ndarray::{Array1, Array2, Array4};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum OptimizerConfig {
    SGD { lr: f32, momentum: f32 },
    Adam { lr: f32, beta1: f32, beta2: f32, epsilon: f32 },
}

impl Default for OptimizerConfig {
    fn default() -> Self {
        OptimizerConfig::Adam {
            lr: 0.001,
            beta1: 0.9,
            beta2: 0.999,
            epsilon: 1e-8,
        }
    }
}

/// Optimizer state for a single parameter
struct ParamState {
    // SGD momentum
    velocity: Option<Vec<f32>>,
    // Adam moments
    m: Option<Vec<f32>>,
    v: Option<Vec<f32>>,
}

pub struct Optimizer {
    pub config: OptimizerConfig,
    states: Vec<Vec<ParamState>>,  // [layer_idx][param_idx]
    step_count: u64,
}

impl Optimizer {
    pub fn new(config: OptimizerConfig) -> Self {
        Self {
            config,
            states: Vec::new(),
            step_count: 0,
        }
    }

    /// Initialize optimizer state for all layers
    pub fn init_for_layers(&mut self, layers: &[Box<dyn Layer>]) {
        self.states.clear();
        for layer in layers {
            let params = layer.params();
            let layer_states: Vec<ParamState> = params.iter().map(|p| {
                let size = p.len();
                match &self.config {
                    OptimizerConfig::SGD { momentum, .. } => ParamState {
                        velocity: if *momentum > 0.0 { Some(vec![0.0; size]) } else { None },
                        m: None,
                        v: None,
                    },
                    OptimizerConfig::Adam { .. } => ParamState {
                        velocity: None,
                        m: Some(vec![0.0; size]),
                        v: Some(vec![0.0; size]),
                    },
                }
            }).collect();
            self.states.push(layer_states);
        }
    }

    /// Apply gradients to all layers
    pub fn step(&mut self, layers: &mut [Box<dyn Layer>]) {
        self.step_count += 1;

        // Ensure states are initialized
        if self.states.len() != layers.len() {
            let layer_refs: Vec<&Box<dyn Layer>> = layers.iter().collect();
            let as_refs: Vec<&dyn Layer> = layer_refs.iter().map(|l| l.as_ref() as &dyn Layer).collect();
            // Re-init — but we need the trait objects...
            // Just do it inline
            self.states.clear();
            for layer in layers.iter() {
                let params = layer.params();
                let layer_states: Vec<ParamState> = params.iter().map(|p| {
                    let size = p.len();
                    match &self.config {
                        OptimizerConfig::SGD { momentum, .. } => ParamState {
                            velocity: if *momentum > 0.0 { Some(vec![0.0; size]) } else { None },
                            m: None,
                            v: None,
                        },
                        OptimizerConfig::Adam { .. } => ParamState {
                            velocity: None,
                            m: Some(vec![0.0; size]),
                            v: Some(vec![0.0; size]),
                        },
                    }
                }).collect();
                self.states.push(layer_states);
            }
        }

        for (layer_idx, layer) in layers.iter_mut().enumerate() {
            let grads: Vec<Vec<f32>> = layer.grads().iter().map(|g| g.as_slice().to_vec()).collect();
            let mut params = layer.params_mut();

            for (param_idx, param) in params.iter_mut().enumerate() {
                if param_idx >= grads.len() { continue; }
                let grad = &grads[param_idx];
                let state = &mut self.states[layer_idx][param_idx];
                let param_slice = param.as_slice().to_vec();
                let updated = Self::compute_update_static(&self.config, self.step_count, &param_slice, grad, state);
                // Write back
                match param {
                    Tensor::D1(ref mut a) => {
                        for (i, v) in updated.iter().enumerate() {
                            a[i] = *v;
                        }
                    }
                    Tensor::D2(ref mut a) => {
                        let flat = a.as_slice_mut().unwrap();
                        for (i, v) in updated.iter().enumerate() {
                            flat[i] = *v;
                        }
                    }
                    Tensor::D4(ref mut a) => {
                        let flat = a.as_slice_mut().unwrap();
                        for (i, v) in updated.iter().enumerate() {
                            flat[i] = *v;
                        }
                    }
                }
            }

            layer.zero_grad();
        }
    }

    fn compute_update_static(config: &OptimizerConfig, step_count: u64, param: &[f32], grad: &[f32], state: &mut ParamState) -> Vec<f32> {
        match config {
            OptimizerConfig::SGD { lr, momentum } => {
                if *momentum > 0.0 {
                    let vel = state.velocity.as_mut().unwrap();
                    param.iter().enumerate().map(|(i, &p)| {
                        vel[i] = momentum * vel[i] + grad[i];
                        p - lr * vel[i]
                    }).collect()
                } else {
                    param.iter().zip(grad.iter()).map(|(p, g)| p - lr * g).collect()
                }
            }
            OptimizerConfig::Adam { lr, beta1, beta2, epsilon } => {
                let m = state.m.as_mut().unwrap();
                let v = state.v.as_mut().unwrap();
                let t = step_count as f32;

                param.iter().enumerate().map(|(i, &p)| {
                    m[i] = beta1 * m[i] + (1.0 - beta1) * grad[i];
                    v[i] = beta2 * v[i] + (1.0 - beta2) * grad[i] * grad[i];
                    let m_hat = m[i] / (1.0 - beta1.powf(t));
                    let v_hat = v[i] / (1.0 - beta2.powf(t));
                    p - lr * m_hat / (v_hat.sqrt() + epsilon)
                }).collect()
            }
        }
    }

    /// Get serializable optimizer state (for .kfdata)
    pub fn get_state(&self) -> OptimizerState {
        OptimizerState {
            step_count: self.step_count,
            config: self.config.clone(),
            // We'd serialize the momentum/adam states here
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptimizerState {
    pub step_count: u64,
    pub config: OptimizerConfig,
}
