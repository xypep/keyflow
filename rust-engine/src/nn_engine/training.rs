use crate::cancel;
use crate::nn_engine::layers::Layer;
use crate::nn_engine::optimizer::Optimizer;
use crate::nn_engine::policy::Policy;
use crate::nn_engine::replay_buffer::{ReplayBuffer, Experience};
use crate::nn_engine::reward::RewardComputer;
use crate::nn_engine::actions::ActionSpace;
use crate::nn_engine::screen;
use crate::nn_engine::tensor::Tensor;
use crate::nn_engine::graph_compiler::{ScreenConfig, OcrConfig, ManualInputConfig};
use crate::nn_engine::{AgentState, AgentMetrics, emit_metrics, emit_status, emit_error};
use ndarray::Array1;
use std::io::Write;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Duration;

/// The compiled, runnable training pipeline
pub struct TrainingPipeline {
    pub layers: Vec<Box<dyn Layer>>,
    pub optimizer: Optimizer,
    pub policy: Policy,
    pub replay_buffer: ReplayBuffer,
    pub reward_computer: RewardComputer,
    pub screen_config: Option<ScreenConfig>,
    pub ocr_config: Option<OcrConfig>,
    pub manual_input: Option<ManualInputConfig>,
    pub action_space: ActionSpace,
    pub gamma: f32,
    pub batch_size: usize,
    pub action_cooldown_ms: u64,
}

impl TrainingPipeline {
    /// Forward pass through all layers
    pub fn forward(&mut self, input: &Tensor, training: bool) -> Tensor {
        let mut x = input.clone();
        for layer in &mut self.layers {
            x = layer.forward(&x, training);
        }
        x
    }

    /// Backward pass through all layers (reverse order)
    pub fn backward(&mut self, grad: &Tensor) {
        let mut g = grad.clone();
        for layer in self.layers.iter_mut().rev() {
            g = layer.backward(&g);
        }
    }

    /// Run a single DQN training step on a mini-batch
    pub fn train_step(&mut self) -> f32 {
        if self.replay_buffer.len() < self.batch_size {
            return 0.0;
        }

        // Clone batch data to avoid borrow conflict with self.forward()
        let batch: Vec<_> = self.replay_buffer.sample(self.batch_size)
            .into_iter().cloned().collect();
        let mut total_loss = 0.0;

        for exp in &batch {
            // Forward pass for current state
            let state = Tensor::D1(Array1::from_vec(exp.state.clone()));
            let q_values = self.forward(&state, true);
            let q_vals = q_values.as_1d().clone();

            // Forward pass for next state (target)
            let next_state = Tensor::D1(Array1::from_vec(exp.next_state.clone()));
            let next_q = self.forward(&next_state, false);
            let max_next_q = next_q.as_1d().iter().cloned().fold(f32::NEG_INFINITY, f32::max);

            // Compute target Q-value
            let target = if exp.done {
                exp.reward
            } else {
                exp.reward + self.gamma * max_next_q
            };

            // Compute loss gradient (only for the taken action)
            let mut grad = Array1::zeros(q_vals.len());
            let error = q_vals[exp.action] - target;
            grad[exp.action] = error; // dL/dQ for MSE
            total_loss += error * error;

            // Backward pass
            // Re-do forward for gradient computation
            let _ = self.forward(&state, true);
            self.backward(&Tensor::D1(grad));
        }

        // Average loss
        total_loss /= batch.len() as f32;

        // Optimizer step
        self.optimizer.step(&mut self.layers);

        total_loss
    }
}

/// Run the agent training loop on a background thread
pub fn run_agent_loop(
    agent_state: Arc<AgentState>,
    mut writer: Box<dyn Write + Send>,
) {
    emit_status(&mut *writer, "starting", "Agent loop starting");

    loop {
        if !agent_state.running.load(Ordering::Relaxed) {
            break;
        }

        agent_state.wait_if_paused();

        if !agent_state.running.load(Ordering::Relaxed) {
            break;
        }

        let mut pipeline_guard = agent_state.pipeline.lock().unwrap();
        let pipeline = match pipeline_guard.as_mut() {
            Some(p) => p,
            None => {
                emit_error(&mut *writer, "No pipeline configured");
                break;
            }
        };

        // Check if this is offline training (ManualInput)
        if let Some(manual) = pipeline.manual_input.clone() {
            drop(pipeline_guard);
            run_offline_training(&manual, &agent_state, &mut *writer);
            break;
        }

        // Online RL step
        let step_result = run_single_step(pipeline);

        match step_result {
            Ok((reward, loss, action_idx)) => {
                let mut metrics = agent_state.metrics.lock().unwrap();
                metrics.step += 1;
                metrics.reward = reward as f64;
                metrics.cumulative_reward += reward as f64;
                metrics.loss = loss as f64;
                metrics.epsilon = pipeline.policy.current_epsilon as f64;

                // Emit metrics every step
                emit_metrics(&mut *writer, &metrics);

                // Decay epsilon periodically
                if metrics.step % 100 == 0 {
                    pipeline.policy.decay_epsilon();
                }
            }
            // Stopped in the middle of a step, the loop ends above
            Err(_) if cancel::is_cancelled() => {}
            Err(e) => {
                emit_error(&mut *writer, &e);
                // Don't break on transient errors (e.g. OCR failed once)
                let _ = cancel::sleep(Duration::from_millis(500));
            }
        }

        drop(pipeline_guard);

        // Action cooldown
        let cooldown = agent_state.pipeline.lock().unwrap()
            .as_ref().map(|p| p.action_cooldown_ms).unwrap_or(100);
        let _ = cancel::sleep(Duration::from_millis(cooldown));
    }

    emit_status(&mut *writer, "stopped", "Agent loop stopped");
}

/// Execute a single observe-act-reward-train step
fn run_single_step(pipeline: &mut TrainingPipeline) -> Result<(f32, f32, usize), String> {
    // 1. Observe: capture screen
    let state_vec = match &pipeline.screen_config {
        Some(sc) => {
            let state = screen::capture_preprocessed(
                sc.x, sc.y, sc.width, sc.height,
                sc.target_w, sc.target_h,
            )?;
            state.to_vec()
        }
        None => return Err("No screen config — cannot observe".to_string()),
    };

    // 2. Forward pass
    let state_tensor = Tensor::D1(Array1::from_vec(state_vec.clone()));
    let q_values = pipeline.forward(&state_tensor, false);

    // 3. Select action
    let action_idx = pipeline.policy.select_action(q_values.as_1d());

    // 4. Execute action
    pipeline.action_space.execute(action_idx)?;

    // Brief pause to let the game state update
    cancel::sleep(Duration::from_millis(50))?;

    // 5. Observe new state
    let next_state_vec = match &pipeline.screen_config {
        Some(sc) => {
            screen::capture_preprocessed(
                sc.x, sc.y, sc.width, sc.height,
                sc.target_w, sc.target_h,
            )?.to_vec()
        }
        None => state_vec.clone(),
    };

    // 6. Compute reward
    let reward_value = match &pipeline.ocr_config {
        Some(oc) => {
            screen::ocr_read_number(oc.x, oc.y, oc.width, oc.height)
                .unwrap_or(0.0)
        }
        None => 0.0,
    };
    let reward = pipeline.reward_computer.compute(reward_value);

    // 7. Store experience
    pipeline.replay_buffer.push(Experience {
        state: state_vec,
        action: action_idx,
        reward,
        next_state: next_state_vec,
        done: false,
    });

    // 8. Train
    let loss = pipeline.train_step();

    Ok((reward, loss, action_idx))
}

/// Run offline training (ManualInput — e.g., XOR)
fn run_offline_training(
    manual: &ManualInputConfig,
    agent_state: &Arc<AgentState>,
    writer: &mut dyn Write,
) {
    let samples = &manual.samples;
    let labels = &manual.labels;

    if samples.is_empty() || labels.is_empty() {
        emit_error(writer, "ManualInput has no samples");
        return;
    }

    emit_status(writer, "training", "Offline training started");

    let mut epoch = 0u64;
    loop {
        if !agent_state.running.load(Ordering::Relaxed) {
            break;
        }
        agent_state.wait_if_paused();
        if !agent_state.running.load(Ordering::Relaxed) {
            break;
        }

        // Not locked while paused or sleeping, others save and load the weights
        let mut pipeline_guard = agent_state.pipeline.lock().unwrap();
        let Some(pipeline) = pipeline_guard.as_mut() else { break };

        let mut epoch_loss = 0.0f32;
        let mut correct = 0usize;

        for (sample, label) in samples.iter().zip(labels.iter()) {
            let input = Tensor::D1(Array1::from_vec(sample.clone()));
            let output = pipeline.forward(&input, true);
            let out_vals = output.as_1d();

            // Compute MSE loss gradient
            let target = Array1::from_vec(label.clone());
            let error = out_vals - &target;
            let loss: f32 = error.iter().map(|e| e * e).sum::<f32>() / error.len() as f32;
            epoch_loss += loss;

            // Check correctness (threshold at 0.5 for binary classification)
            let predicted: Vec<usize> = out_vals.iter().map(|&v| if v > 0.5 { 1 } else { 0 }).collect();
            let expected: Vec<usize> = label.iter().map(|&v| if v > 0.5 { 1 } else { 0 }).collect();
            if predicted == expected {
                correct += 1;
            }

            // Backward pass with MSE gradient
            let grad = Tensor::D1(error * 2.0 / target.len() as f32);
            let _ = pipeline.forward(&input, true);
            pipeline.backward(&grad);
        }

        // Optimizer step (once per epoch, gradients accumulated)
        pipeline.optimizer.step(&mut pipeline.layers);
        drop(pipeline_guard);

        epoch += 1;
        epoch_loss /= samples.len() as f32;

        let mut metrics = agent_state.metrics.lock().unwrap();
        metrics.episode = epoch;
        metrics.loss = epoch_loss as f64;
        metrics.reward = correct as f64 / samples.len() as f64; // accuracy as "reward"
        metrics.cumulative_reward = metrics.reward;

        emit_metrics(writer, &metrics);
        drop(metrics);

        // Small delay to not spam
        let _ = cancel::sleep(Duration::from_millis(10));
    }

    emit_status(writer, "finished", &format!("Offline training completed after {} epochs", epoch));
}
