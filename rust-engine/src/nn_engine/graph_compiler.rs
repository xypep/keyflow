use crate::nn_engine::layers::{Layer, ActivationType};
use crate::nn_engine::layers::dense::DenseLayer;
use crate::nn_engine::layers::conv2d::Conv2dLayer;
use crate::nn_engine::layers::activation::ActivationLayer;
use crate::nn_engine::layers::dropout::DropoutLayer;
use crate::nn_engine::layers::output::OutputLayer;
use crate::nn_engine::actions::{ActionSpace, AgentAction, MouseButtonType};
use crate::nn_engine::reward::{RewardConfig, RewardComputer};
use crate::nn_engine::policy::{PolicyConfig, Policy};
use crate::nn_engine::replay_buffer::ReplayBuffer;
use crate::nn_engine::optimizer::{OptimizerConfig, Optimizer};
use crate::nn_engine::training::TrainingPipeline;
use serde::{Deserialize, Serialize};

/// The graph JSON sent from the user interface
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentGraph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphNode {
    pub id: String,
    #[serde(rename = "type")]
    pub node_type: String,
    pub params: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    #[serde(default)]
    pub source_handle: Option<String>,
    #[serde(default)]
    pub target_handle: Option<String>,
}

/// Screen capture configuration extracted from graph
#[derive(Debug, Clone)]
pub struct ScreenConfig {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub interval_ms: u64,
    pub target_w: usize,
    pub target_h: usize,
    pub grayscale: bool,
}

/// OCR configuration
#[derive(Debug, Clone)]
pub struct OcrConfig {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Manual input for offline training (XOR etc.)
#[derive(Debug, Clone)]
pub struct ManualInputConfig {
    pub samples: Vec<Vec<f32>>,
    pub labels: Vec<Vec<f32>>,
}

/// Compile an agent graph JSON into a runnable TrainingPipeline
pub fn compile_graph(graph: &AgentGraph) -> Result<TrainingPipeline, String> {
    // Extract node configs
    let mut screen_config: Option<ScreenConfig> = None;
    let mut ocr_config: Option<OcrConfig> = None;
    let mut manual_input: Option<ManualInputConfig> = None;
    let mut layers: Vec<Box<dyn Layer>> = Vec::new();
    let mut action_space: Option<ActionSpace> = None;
    let mut reward_config = RewardConfig::Delta;
    let mut policy_config = PolicyConfig::default();
    let mut optimizer_config = OptimizerConfig::default();
    let mut replay_capacity: usize = 10000;
    let mut lr: f32 = 0.001;
    let mut gamma: f32 = 0.99;
    let mut batch_size: usize = 32;
    let mut action_cooldown_ms: u64 = 100;

    // Track current data dimension flowing through the network
    let mut current_size: usize = 0;
    let mut target_w: usize = 84;
    let mut target_h: usize = 84;
    let mut is_grayscale = false;

    // Topological sort: simple approach — process in order of edges
    let ordered_nodes = topological_sort(&graph.nodes, &graph.edges)?;

    for node in &ordered_nodes {
        let p = &node.params;
        match node.node_type.as_str() {
            "screen_capture" => {
                let x = p.get("x").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let y = p.get("y").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let w = p.get("width").and_then(|v| v.as_i64()).unwrap_or(400) as i32;
                let h = p.get("height").and_then(|v| v.as_i64()).unwrap_or(400) as i32;
                let interval = p.get("interval_ms").and_then(|v| v.as_u64()).unwrap_or(300);

                screen_config = Some(ScreenConfig {
                    x, y, width: w, height: h, interval_ms: interval,
                    target_w, target_h, grayscale: false,
                });
                current_size = (w * h * 3) as usize; // RGB
            }

            "ocr_reader" => {
                let x = p.get("x").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let y = p.get("y").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
                let w = p.get("width").and_then(|v| v.as_i64()).unwrap_or(200) as i32;
                let h = p.get("height").and_then(|v| v.as_i64()).unwrap_or(50) as i32;
                ocr_config = Some(OcrConfig { x, y, width: w, height: h });
            }

            "manual_input" => {
                let samples: Vec<Vec<f32>> = serde_json::from_value(
                    p.get("samples").cloned().unwrap_or(serde_json::json!([]))
                ).unwrap_or_default();
                let labels: Vec<Vec<f32>> = serde_json::from_value(
                    p.get("labels").cloned().unwrap_or(serde_json::json!([]))
                ).unwrap_or_default();
                if !samples.is_empty() {
                    current_size = samples[0].len();
                }
                manual_input = Some(ManualInputConfig { samples, labels });
            }

            "grayscale" => {
                is_grayscale = true;
                if let Some(ref mut sc) = screen_config {
                    sc.grayscale = true;
                    current_size = (sc.width * sc.height) as usize;
                }
            }

            "resize" => {
                target_w = p.get("width").and_then(|v| v.as_u64()).unwrap_or(84) as usize;
                target_h = p.get("height").and_then(|v| v.as_u64()).unwrap_or(84) as usize;
                if let Some(ref mut sc) = screen_config {
                    sc.target_w = target_w;
                    sc.target_h = target_h;
                }
                current_size = target_w * target_h;
            }

            "flatten" => {
                // Size stays the same, just marks that we're working with 1D from here
            }

            "normalize" => {
                // Processing node, doesn't change size
            }

            "dense_layer" => {
                let neurons = p.get("neurons").and_then(|v| v.as_u64()).unwrap_or(128) as usize;
                let act_str = p.get("activation").and_then(|v| v.as_str()).unwrap_or("relu");
                let activation = parse_activation(act_str);

                if current_size == 0 {
                    return Err("DenseLayer has no input size — connect an input node first".to_string());
                }

                layers.push(Box::new(DenseLayer::new(current_size, neurons, activation)));
                current_size = neurons;
            }

            "conv_layer" => {
                let filters = p.get("filters").and_then(|v| v.as_u64()).unwrap_or(32) as usize;
                let kernel = p.get("kernel_size").and_then(|v| v.as_u64()).unwrap_or(3) as usize;
                let stride = p.get("stride").and_then(|v| v.as_u64()).unwrap_or(1) as usize;
                let padding = p.get("padding").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                let act_str = p.get("activation").and_then(|v| v.as_str()).unwrap_or("relu");
                let activation = parse_activation(act_str);

                let in_channels = if is_grayscale { 1 } else { 3 };
                let in_h = target_h;
                let in_w = target_w;

                layers.push(Box::new(Conv2dLayer::new(
                    in_channels, filters, kernel, stride, padding, activation, in_h, in_w,
                )));

                let out_h = (in_h + 2 * padding - kernel) / stride + 1;
                let out_w = (in_w + 2 * padding - kernel) / stride + 1;
                current_size = filters * out_h * out_w;
            }

            "activation_fn" => {
                let act_str = p.get("activation").and_then(|v| v.as_str()).unwrap_or("relu");
                let activation = parse_activation(act_str);
                layers.push(Box::new(ActivationLayer::new(activation)));
            }

            "dropout_layer" => {
                let rate = p.get("rate").and_then(|v| v.as_f64()).unwrap_or(0.5) as f32;
                layers.push(Box::new(DropoutLayer::new(rate)));
            }

            "output_layer" => {
                let size = p.get("size").and_then(|v| v.as_u64()).unwrap_or(3) as usize;
                let act_str = p.get("activation").and_then(|v| v.as_str()).unwrap_or("none");
                let activation = parse_activation(act_str);
                layers.push(Box::new(OutputLayer::new(current_size, size, activation)));
                current_size = size;
            }

            "action_space" => {
                let actions_json: Vec<serde_json::Value> = serde_json::from_value(
                    p.get("actions").cloned().unwrap_or(serde_json::json!([]))
                ).unwrap_or_default();

                let actions: Vec<AgentAction> = actions_json.iter().map(|a| {
                    serde_json::from_value(a.clone()).unwrap_or(AgentAction::Noop)
                }).collect();

                if actions.is_empty() {
                    return Err("ActionSpace must have at least one action".to_string());
                }
                action_space = Some(ActionSpace::new(actions));
            }

            "goal_node" => {
                let text = p.get("text").and_then(|v| v.as_str()).unwrap_or("").to_string();
                reward_config = RewardConfig::Goal { text };
            }

            "delta_reward" => {
                reward_config = RewardConfig::Delta;
            }

            "binary_reward" => {
                let threshold = p.get("threshold").and_then(|v| v.as_f64()).unwrap_or(0.5) as f32;
                let above = p.get("above").and_then(|v| v.as_bool()).unwrap_or(true);
                reward_config = RewardConfig::Binary { threshold, above };
            }

            "custom_reward" => {
                let scale = p.get("scale").and_then(|v| v.as_f64()).unwrap_or(1.0) as f32;
                let step_penalty = p.get("step_penalty").and_then(|v| v.as_f64()).unwrap_or(0.0) as f32;
                reward_config = RewardConfig::Custom { scale, step_penalty };
            }

            "training_config" => {
                lr = p.get("lr").and_then(|v| v.as_f64()).unwrap_or(0.001) as f32;
                gamma = p.get("gamma").and_then(|v| v.as_f64()).unwrap_or(0.99) as f32;
                batch_size = p.get("batch_size").and_then(|v| v.as_u64()).unwrap_or(32) as usize;
                action_cooldown_ms = p.get("action_cooldown_ms").and_then(|v| v.as_u64()).unwrap_or(100);

                let opt_type = p.get("optimizer").and_then(|v| v.as_str()).unwrap_or("adam");
                optimizer_config = match opt_type {
                    "sgd" => {
                        let momentum = p.get("momentum").and_then(|v| v.as_f64()).unwrap_or(0.0) as f32;
                        OptimizerConfig::SGD { lr, momentum }
                    }
                    _ => OptimizerConfig::Adam {
                        lr,
                        beta1: 0.9,
                        beta2: 0.999,
                        epsilon: 1e-8,
                    },
                };

                let eps_start = p.get("epsilon_start").and_then(|v| v.as_f64()).unwrap_or(1.0) as f32;
                let eps_end = p.get("epsilon_end").and_then(|v| v.as_f64()).unwrap_or(0.01) as f32;
                let eps_decay = p.get("epsilon_decay").and_then(|v| v.as_f64()).unwrap_or(0.995) as f32;
                policy_config = PolicyConfig::EpsilonGreedy {
                    epsilon_start: eps_start,
                    epsilon_end: eps_end,
                    epsilon_decay: eps_decay,
                };
            }

            "replay_buffer" => {
                replay_capacity = p.get("capacity").and_then(|v| v.as_u64()).unwrap_or(10000) as usize;
            }

            "policy_node" => {
                let strategy = p.get("strategy").and_then(|v| v.as_str()).unwrap_or("epsilon_greedy");
                policy_config = match strategy {
                    "greedy" => PolicyConfig::Greedy,
                    "softmax" => {
                        let temp = p.get("temperature").and_then(|v| v.as_f64()).unwrap_or(1.0) as f32;
                        PolicyConfig::Softmax { temperature: temp }
                    }
                    _ => {
                        let eps_start = p.get("epsilon_start").and_then(|v| v.as_f64()).unwrap_or(1.0) as f32;
                        let eps_end = p.get("epsilon_end").and_then(|v| v.as_f64()).unwrap_or(0.01) as f32;
                        let eps_decay = p.get("epsilon_decay").and_then(|v| v.as_f64()).unwrap_or(0.995) as f32;
                        PolicyConfig::EpsilonGreedy {
                            epsilon_start: eps_start,
                            epsilon_end: eps_end,
                            epsilon_decay: eps_decay,
                        }
                    }
                };
            }

            // Monitor nodes are UI-only, no Rust logic needed
            "reward_chart" | "action_log" | "loss_display" | "heatmap_overlay" => {}

            // Mouse/Key nodes are referenced by ActionSpace
            "mouse_click" | "mouse_move" | "key_press" | "delay" => {}

            "pixel_sampler" => {
                // Would need special handling — skip for now
            }

            other => {
                eprintln!("[GraphCompiler] Unknown node type: {}", other);
            }
        }
    }

    if layers.is_empty() {
        return Err("Graph has no neural network layers".to_string());
    }

    // Build the pipeline
    let mut optimizer = Optimizer::new(optimizer_config);
    optimizer.init_for_layers(&layers);

    Ok(TrainingPipeline {
        layers,
        optimizer,
        policy: Policy::new(policy_config),
        replay_buffer: ReplayBuffer::new(replay_capacity),
        reward_computer: RewardComputer::new(reward_config),
        screen_config,
        ocr_config,
        manual_input,
        action_space: action_space.unwrap_or_else(|| ActionSpace::new(vec![AgentAction::Noop])),
        gamma,
        batch_size,
        action_cooldown_ms,
    })
}

fn parse_activation(s: &str) -> ActivationType {
    match s.to_lowercase().as_str() {
        "relu" => ActivationType::ReLU,
        "sigmoid" => ActivationType::Sigmoid,
        "tanh" => ActivationType::Tanh,
        "softmax" => ActivationType::Softmax,
        _ => ActivationType::None,
    }
}

/// Simple topological sort based on edges
fn topological_sort(nodes: &[GraphNode], edges: &[GraphEdge]) -> Result<Vec<GraphNode>, String> {
    use std::collections::{HashMap, HashSet, VecDeque};

    let mut in_degree: HashMap<&str, usize> = HashMap::new();
    let mut adjacency: HashMap<&str, Vec<&str>> = HashMap::new();
    let node_map: HashMap<&str, &GraphNode> = nodes.iter().map(|n| (n.id.as_str(), n)).collect();

    for node in nodes {
        in_degree.entry(node.id.as_str()).or_insert(0);
        adjacency.entry(node.id.as_str()).or_insert_with(Vec::new);
    }

    for edge in edges {
        *in_degree.entry(edge.target.as_str()).or_insert(0) += 1;
        adjacency.entry(edge.source.as_str()).or_insert_with(Vec::new)
            .push(edge.target.as_str());
    }

    let mut queue: VecDeque<&str> = in_degree.iter()
        .filter(|(_, &deg)| deg == 0)
        .map(|(&id, _)| id)
        .collect();

    let mut sorted = Vec::new();
    while let Some(id) = queue.pop_front() {
        if let Some(node) = node_map.get(id) {
            sorted.push((*node).clone());
        }
        if let Some(neighbors) = adjacency.get(id) {
            for &next in neighbors {
                let deg = in_degree.get_mut(next).unwrap();
                *deg -= 1;
                if *deg == 0 {
                    queue.push_back(next);
                }
            }
        }
    }

    if sorted.len() != nodes.len() {
        return Err("Graph has cycles — check your connections".to_string());
    }

    Ok(sorted)
}
