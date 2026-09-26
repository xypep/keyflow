use rand::seq::SliceRandom;
use serde::{Deserialize, Serialize};

/// A single experience tuple (s, a, r, s', done)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Experience {
    pub state: Vec<f32>,
    pub action: usize,
    pub reward: f32,
    pub next_state: Vec<f32>,
    pub done: bool,
}

/// Circular replay buffer for DQN-style experience replay
pub struct ReplayBuffer {
    pub capacity: usize,
    buffer: Vec<Experience>,
    position: usize,
}

impl ReplayBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            capacity,
            buffer: Vec::with_capacity(capacity),
            position: 0,
        }
    }

    pub fn push(&mut self, exp: Experience) {
        if self.buffer.len() < self.capacity {
            self.buffer.push(exp);
        } else {
            self.buffer[self.position] = exp;
        }
        self.position = (self.position + 1) % self.capacity;
    }

    pub fn sample(&self, batch_size: usize) -> Vec<&Experience> {
        let mut rng = rand::thread_rng();
        let mut indices: Vec<usize> = (0..self.buffer.len()).collect();
        indices.shuffle(&mut rng);
        indices.truncate(batch_size);
        indices.iter().map(|&i| &self.buffer[i]).collect()
    }

    pub fn len(&self) -> usize {
        self.buffer.len()
    }

    pub fn clear(&mut self) {
        self.buffer.clear();
        self.position = 0;
    }

    /// Get all experiences for serialization
    pub fn experiences(&self) -> &[Experience] {
        &self.buffer
    }

    /// Load experiences from deserialized data
    pub fn load(&mut self, experiences: Vec<Experience>) {
        self.buffer = experiences;
        if self.buffer.len() > self.capacity {
            self.buffer.truncate(self.capacity);
        }
        self.position = self.buffer.len() % self.capacity;
    }
}
