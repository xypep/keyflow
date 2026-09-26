use ndarray::Array1;
use rand::Rng;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum PolicyConfig {
    EpsilonGreedy {
        epsilon_start: f32,
        epsilon_end: f32,
        epsilon_decay: f32,
    },
    Greedy,
    Softmax {
        temperature: f32,
    },
}

impl Default for PolicyConfig {
    fn default() -> Self {
        PolicyConfig::EpsilonGreedy {
            epsilon_start: 1.0,
            epsilon_end: 0.01,
            epsilon_decay: 0.995,
        }
    }
}

pub struct Policy {
    pub config: PolicyConfig,
    pub current_epsilon: f32,
}

impl Policy {
    pub fn new(config: PolicyConfig) -> Self {
        let epsilon = match &config {
            PolicyConfig::EpsilonGreedy { epsilon_start, .. } => *epsilon_start,
            _ => 0.0,
        };
        Self {
            config,
            current_epsilon: epsilon,
        }
    }

    /// Select an action given Q-values
    pub fn select_action(&mut self, q_values: &Array1<f32>) -> usize {
        let mut rng = rand::thread_rng();

        match &self.config {
            PolicyConfig::EpsilonGreedy { epsilon_end, epsilon_decay, .. } => {
                if rng.gen::<f32>() < self.current_epsilon {
                    // Random action
                    rng.gen_range(0..q_values.len())
                } else {
                    // Greedy action
                    argmax(q_values)
                }
            }
            PolicyConfig::Greedy => argmax(q_values),
            PolicyConfig::Softmax { temperature } => {
                let temp = temperature.max(0.01);
                let scaled: Array1<f32> = q_values.mapv(|v| v / temp);
                let max = scaled.iter().cloned().fold(f32::NEG_INFINITY, f32::max);
                let exp: Array1<f32> = scaled.mapv(|v| (v - max).exp());
                let sum = exp.sum();
                let probs: Array1<f32> = exp / sum;

                let r: f32 = rng.gen();
                let mut cumulative = 0.0;
                for (i, &p) in probs.iter().enumerate() {
                    cumulative += p;
                    if r <= cumulative {
                        return i;
                    }
                }
                probs.len() - 1
            }
        }
    }

    /// Decay epsilon after each episode
    pub fn decay_epsilon(&mut self) {
        if let PolicyConfig::EpsilonGreedy { epsilon_end, epsilon_decay, .. } = &self.config {
            self.current_epsilon = (self.current_epsilon * epsilon_decay).max(*epsilon_end);
        }
    }
}

fn argmax(arr: &Array1<f32>) -> usize {
    arr.iter()
        .enumerate()
        .max_by(|(_, a), (_, b)| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal))
        .map(|(i, _)| i)
        .unwrap_or(0)
}
