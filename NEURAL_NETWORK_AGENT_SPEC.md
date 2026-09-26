# KeyFlow -- Visual Neural Network Agent System

## Design Specification

**Version:** 1.0
**Date:** 2026-03-20
**Status:** Implementation-Ready

---

## Table of Contents

1. [Overview](#1-overview)
2. [System Architecture](#2-system-architecture)
3. [IPC Protocol Extensions](#3-ipc-protocol-extensions)
4. [Graph Editor Upgrade](#4-graph-editor-upgrade)
5. [Node Type Catalog](#5-node-type-catalog)
6. [Port Type System](#6-port-type-system)
7. [Node Trait Interface](#7-node-trait-interface)
8. [NN Engine (Rust Sidecar)](#8-nn-engine-rust-sidecar)
9. [Training Pipeline](#9-training-pipeline)
10. [Data Storage and Persistence](#10-data-storage-and-persistence)
11. [UI and Monitoring](#11-ui-and-monitoring)
12. [Templates](#12-templates)
13. [Build Order](#13-build-order)
14. [Future Work](#14-future-work)

---

## 1. Overview

KeyFlow is a visual automation tool built on Electron + React with a Rust sidecar engine. This specification extends KeyFlow with a visual neural network agent system that allows users to construct, train, and deploy reinforcement learning agents entirely through a drag-and-drop graph editor. Users wire together input, processing, neural network, reward, training, action, and monitor nodes to create agents that learn to interact with on-screen applications.

### Design Principles

- **Visual-first**: Every aspect of agent construction, from network architecture to reward shaping, is represented as a node in the graph.
- **CPU-first, GPU-ready**: Version 1 ships with a pure CPU engine built on `ndarray`. The engine interface is designed for a clean swap to the `burn` crate for GPU acceleration in a later release.
- **Integrated, not bolted on**: The NN agent system reuses and upgrades the existing graph editor rather than introducing a separate UI surface.
- **Streaming, not polling**: Metrics flow over the existing IPC channel as events; the renderer subscribes and updates in real time.

---

## 2. System Architecture

### Layer Diagram

```
+------------------------------------------------------------+
|                   Electron Renderer (React)                 |
|                                                             |
|  +------------------+  +----------------+  +--------------+ |
|  |  Graph Editor    |  |  Node Palette  |  |  Property    | |
|  |  (XYFlow)        |  |  (Left Panel)  |  |  Panel       | |
|  |  - NN nodes      |  |  - Categorized |  |  (Right)     | |
|  |  - Macro nodes   |  |  - Draggable   |  |  - Config    | |
|  |  - Monitor nodes |  |  - Searchable  |  |  - Params    | |
|  +--------+---------+  +----------------+  +--------------+ |
|           |                                                  |
|  +--------v-------------------------------------------------+|
|  |  Training Toolbar (Start/Pause/Reset, metrics, speed)    ||
|  +----------------------------------------------------------+|
+---------------------------+----------------------------------+
                            |
                     JSON over stdin/stdout
                     (Named Pipe IPC)
                            |
+---------------------------v----------------------------------+
|                   Electron Main Process                      |
|                                                              |
|  +----------------------------------------------------------+|
|  |  RustBridge                                               ||
|  |  - Spawns keyflow-engine sidecar                          ||
|  |  - Multiplexes RPC calls and event streams                ||
|  |  - Routes nn_engine RPC methods                           ||
|  +----------------------------------------------------------+|
+---------------------------+----------------------------------+
                            |
                     JSON over stdin/stdout
                     (Named Pipe IPC)
                            |
+---------------------------v----------------------------------+
|                   Rust Sidecar (keyflow-engine)               |
|                                                              |
|  +-------------------+  +----------------------------------+ |
|  |  Existing Modules |  |  nn_engine (NEW)                 | |
|  |  - macro_engine   |  |  - graph_compiler                | |
|  |  - input_capture  |  |  - tensor (ndarray wrapper)      | |
|  |  - actions        |  |  - layers/ (dense, conv2d, etc.) | |
|  |                   |  |  - optimizer (SGD, Adam)          | |
|  |                   |  |  - training (background thread)   | |
|  |                   |  |  - replay_buffer                  | |
|  |                   |  |  - policy (epsilon-greedy, etc.)  | |
|  |                   |  |  - reward (delta, binary, custom) | |
|  |                   |  |  - screen (capture, preprocess)   | |
|  |                   |  |  - ocr (Tesseract wrapper)        | |
|  |                   |  |  - actions (mouse/kb dispatch)    | |
|  |                   |  |  - weights_io (LZ4 save/load)     | |
|  +-------------------+  +----------------------------------+ |
+--------------------------------------------------------------+
```

### Communication Flow

All communication between the renderer and the Rust sidecar travels over the existing named-pipe IPC channel (stdin/stdout JSON). No additional pipes or sockets are introduced. The training loop runs at 3--10 frames per second, producing one metrics event per frame. At this rate, the IPC channel is not at risk of flooding.

```
Renderer                   Main Process                Rust Sidecar
   |                            |                            |
   |-- start_agent(graph_json)->|-- RPC: start_agent ------->|
   |                            |                            |-- spawn training thread
   |                            |                            |
   |                            |<-- event: agent:status ----|  (status: "running")
   |<-- forward event ----------|                            |
   |                            |                            |
   |                            |<-- event: agent:metrics ---|  (episode, reward, loss, epsilon)
   |<-- forward event ----------|                            |
   |                            |                            |
   |-- pause_agent ------------>|-- RPC: pause_agent ------->|
   |                            |<-- event: agent:status ----|  (status: "paused")
   |                            |                            |
   |-- save_weights ----------->|-- RPC: save_weights ------>|
   |                            |<-- RPC response (ok/err) --|
   |<-- response ---------------|                            |
```

---

## 3. IPC Protocol Extensions

### New RPC Methods

| Method             | Parameters                          | Returns           | Description                                    |
|--------------------|-------------------------------------|-------------------|------------------------------------------------|
| `start_agent`      | `{ graph: GraphJSON }`              | `{ ok: bool }`    | Compile graph and begin training loop          |
| `pause_agent`      | `{}`                                | `{ ok: bool }`    | Pause training (agent stops acting)            |
| `resume_agent`     | `{}`                                | `{ ok: bool }`    | Resume paused training                         |
| `reset_agent`      | `{}`                                | `{ ok: bool }`    | Stop training, clear weights and replay buffer |
| `save_weights`     | `{ path?: string }`                 | `{ path: string }`| Save weights to file (uses configured or default path) |
| `load_weights`     | `{ path: string }`                  | `{ ok: bool }`    | Load weights from file into current graph      |
| `set_weights_path` | `{ path: string }`                  | `{ ok: bool }`    | Set the auto-save path for this project        |

### New Events

| Event            | Payload                                                                 | Frequency       |
|------------------|-------------------------------------------------------------------------|-----------------|
| `agent:metrics`  | `{ episode: int, step: int, reward: float, loss: float, epsilon: float, fps: float }` | Every frame (3--10 Hz) |
| `agent:status`   | `{ status: "running" | "paused" | "stopped" | "error", message?: string }` | On state change  |
| `agent:error`    | `{ code: string, message: string, recoverable: bool }`                 | On error         |

### Message Envelope

All messages use the existing envelope format:

```json
{
  "id": "uuid-v4",
  "type": "rpc" | "event",
  "method": "start_agent",
  "params": { ... }
}
```

---

## 4. Graph Editor Upgrade

### Scope

The existing read-only XYFlow graph is upgraded to a fully interactive editor. This upgrade applies to BOTH macro flow editing AND neural network agent workflows. This is a full upgrade of the graph component, not a separate NN-only editor.

The NN editor is ONLY visible in the Graph view tab. It is not accessible from the list view or other tabs.

### Capabilities Added

| Capability              | Description                                                              |
|-------------------------|--------------------------------------------------------------------------|
| Node palette            | Left sidebar with categorized, draggable node types                      |
| Port system             | Typed input/output ports with visual connectors                          |
| Type-validated edges    | Mismatched port types show a red X on hover; connection is rejected      |
| Edge drawing            | Click-drag from output port to input port to create connection           |
| Edge deletion           | Select edge and press Delete, or right-click context menu                |
| Multi-select            | Shift+click or drag rectangle to select multiple nodes                   |
| Undo/Redo               | Ctrl+Z / Ctrl+Shift+Z with full operation stack                          |
| Property panel           | Right sidebar (reuses existing panel) for node configuration             |
| Training toolbar        | Top bar visible when NN nodes are present in the graph                   |
| Bidirectional sync      | Graph is source of truth for NN nodes; bidirectional sync with list for macro action nodes |

### Training Toolbar

Visible at the top of the graph editor when one or more NN-related nodes are present.

```
+------------------------------------------------------------------------+
| [> Start] [|| Pause] [<< Reset]  Ep: 0342  R: +12.5  L: 0.0034       |
|                                   Eps: 0.15  Speed: [=====>----] 5 fps |
+------------------------------------------------------------------------+
```

| Control        | Behavior                                           |
|----------------|----------------------------------------------------|
| Start          | Compiles graph, sends `start_agent` RPC             |
| Pause          | Sends `pause_agent` RPC, greys out graph            |
| Reset          | Sends `reset_agent` RPC, clears all metrics         |
| Episode (Ep)   | Current episode count from `agent:metrics`          |
| Reward (R)     | Latest episode reward from `agent:metrics`          |
| Loss (L)       | Latest training loss from `agent:metrics`           |
| Epsilon (Eps)  | Current exploration rate from `agent:metrics`       |
| Speed slider   | Adjustable delay between steps (1--10 fps)          |

### Save/Load Weights

Two buttons in the training toolbar:

- **Save Weights** (Ctrl+Shift+S): Triggers `save_weights` RPC.
- **Load Weights**: Opens file dialog, triggers `load_weights` RPC.

---

## 5. Node Type Catalog

### Summary Table (25 Node Types)

| #  | Category   | Node Name       | Inputs         | Outputs  | Color  |
|----|------------|-----------------|----------------|----------|--------|
| 1  | Input      | ScreenCapture   | --             | image    | Blue   |
| 2  | Input      | PixelSampler    | --             | float[]  | Blue   |
| 3  | Input      | OCRReader       | --             | float    | Blue   |
| 4  | Input      | ManualInput     | --             | float[]  | Blue   |
| 5  | Processing | Normalize       | float[]        | float[]  | Gray   |
| 6  | Processing | Flatten         | image          | float[]  | Gray   |
| 7  | Processing | Grayscale       | image          | image    | Gray   |
| 8  | Processing | Resize          | image          | image    | Gray   |
| 9  | NN         | DenseLayer      | float[]        | float[]  | Purple |
| 10 | NN         | ConvLayer       | image          | image    | Purple |
| 11 | NN         | ActivationFn    | float[]        | float[]  | Purple |
| 12 | NN         | DropoutLayer    | float[]        | float[]  | Purple |
| 13 | NN         | OutputLayer     | float[]        | float[]  | Purple |
| 14 | Reward     | GoalNode        | --             | float    | Gold   |
| 15 | Reward     | DeltaReward     | float          | float    | Gold   |
| 16 | Reward     | BinaryReward    | float          | float    | Gold   |
| 17 | Reward     | CustomReward    | float[]        | float    | Gold   |
| 18 | Training   | TrainingConfig  | --             | config   | Green  |
| 19 | Training   | ReplayBuffer    | --             | config   | Green  |
| 20 | Training   | PolicyNode      | float[], config| action   | Green  |
| 21 | Action     | ActionSpace     | action         | dispatch | Orange |
| 22 | Action     | MouseClick      | --             | --       | Orange |
| 23 | Action     | MouseMove       | --             | --       | Orange |
| 24 | Action     | KeyPress        | --             | --       | Orange |
| 25 | Action     | Delay           | --             | --       | Orange |
| 26 | Monitor    | RewardChart     | metrics        | visual   | Teal   |
| 27 | Monitor    | ActionLog       | metrics        | visual   | Teal   |
| 28 | Monitor    | LossDisplay     | metrics        | visual   | Teal   |
| 29 | Monitor    | HeatmapOverlay  | image, float[] | visual   | Teal   |

### Detailed Node Specifications

#### 5.1 Input Nodes

**ScreenCapture**
- Category: Input
- Outputs: `image`
- Configuration:
  - `region`: `{ x: int, y: int, w: int, h: int }` -- screen region to capture (default: full screen)
  - `interval_ms`: `int` -- capture interval in milliseconds (default: 300)
- Behavior: Captures a screenshot of the specified region at the configured interval. Outputs raw pixel data as an image tensor.

**PixelSampler**
- Category: Input
- Outputs: `float[]`
- Configuration:
  - `coordinates`: `[{ x: int, y: int }, ...]` -- list of pixel coordinates to sample
- Behavior: Reads RGB values at each specified coordinate. Output length = coordinates.length * 3.

**OCRReader**
- Category: Input
- Outputs: `float`
- Configuration:
  - `region`: `{ x: int, y: int, w: int, h: int }` -- screen region to read
  - `regex_filter`: `string` -- regex to extract numeric value from OCR text (default: `\d+`)
- Behavior: Captures region, runs Tesseract OCR, applies regex, parses result as float. Returns 0.0 on parse failure.

**ManualInput**
- Category: Input
- Outputs: `float[]`
- Configuration:
  - `data`: `[{ input: float[], label: float[] }, ...]` -- list of input-output pairs
  - `labels`: `string[]` -- optional human-readable labels
- Behavior: Cycles through data entries during training. Used for supervised learning tasks (e.g., XOR).

#### 5.2 Processing Nodes

**Normalize**
- Category: Processing
- Inputs: `float[]`
- Outputs: `float[]`
- Configuration:
  - `range`: `"[0,1]"` | `"[-1,1]"` (default: `"[0,1]"`)
- Behavior: Scales input values to the configured range using min-max normalization.

**Flatten**
- Category: Processing
- Inputs: `image`
- Outputs: `float[]`
- Behavior: Reshapes a 3D image tensor (H x W x C) into a 1D float array. No configuration needed.

**Grayscale**
- Category: Processing
- Inputs: `image`
- Outputs: `image`
- Behavior: Converts an RGB image to single-channel grayscale using luminance weights (0.299R + 0.587G + 0.114B).

**Resize**
- Category: Processing
- Inputs: `image`
- Outputs: `image`
- Configuration:
  - `width`: `int` (default: 84)
  - `height`: `int` (default: 84)
- Behavior: Resizes image to target dimensions using bilinear interpolation.

#### 5.3 Neural Network Nodes

**DenseLayer**
- Category: NN
- Inputs: `float[]`
- Outputs: `float[]`
- Configuration:
  - `neurons`: `int` -- number of output neurons
  - `activation`: `"ReLU"` | `"Sigmoid"` | `"Tanh"` | `"None"` (default: `"ReLU"`)
- Behavior: Fully-connected layer. Computes `activation(W * x + b)`. Weights initialized with He initialization (ReLU) or Xavier (Sigmoid/Tanh).

**ConvLayer**
- Category: NN
- Inputs: `image`
- Outputs: `image`
- Configuration:
  - `filters`: `int` -- number of output channels (default: 32)
  - `kernel_size`: `int` (default: 3)
  - `stride`: `int` (default: 1)
  - `padding`: `int` (default: 0)
  - `activation`: `"ReLU"` | `"Sigmoid"` | `"Tanh"` | `"None"` (default: `"ReLU"`)
- Behavior: 2D convolution over image input. Output dimensions follow standard convolution formula: `out = floor((in + 2*padding - kernel_size) / stride) + 1`.

**ActivationFn**
- Category: NN
- Inputs: `float[]`
- Outputs: `float[]`
- Configuration:
  - `type`: `"ReLU"` | `"Sigmoid"` | `"Tanh"` | `"Softmax"` | `"LeakyReLU"`
- Behavior: Applies activation function element-wise (Softmax applied across full vector).

**DropoutLayer**
- Category: NN
- Inputs: `float[]`
- Outputs: `float[]`
- Configuration:
  - `rate`: `float` (default: 0.5) -- probability of zeroing each element
- Behavior: During training, randomly zeros elements with probability `rate` and scales remaining by `1/(1-rate)`. During inference, acts as identity (pass-through).

**OutputLayer**
- Category: NN
- Inputs: `float[]`
- Outputs: `float[]`
- Configuration:
  - `size`: `int` -- number of output units (typically matches action space size)
  - `activation`: `"None"` | `"Softmax"` | `"Sigmoid"` | `"Tanh"` (default: `"None"`)
- Behavior: Final dense layer. When activation is `None`, outputs raw Q-values for DQN-style training.

#### 5.4 Reward Nodes

**GoalNode**
- Category: Reward
- Outputs: `float`
- Configuration:
  - `goal_text`: `string` -- natural language goal description
- Behavior: Parses `goal_text` using keyword matching to infer a reward template:

| Keyword      | Inferred Reward Logic                                      |
|--------------|------------------------------------------------------------|
| "maximize"   | `reward = +1 * delta(value)` (positive for increase)       |
| "minimize"   | `reward = -1 * delta(value)` (positive for decrease)       |
| "reach"      | `reward = +10 if value >= target else -0.1`                |
| "avoid"      | `reward = -10 if condition_met else +0.1`                  |

The inferred reward template is displayed on the node with an override option. Users can manually edit the generated reward expression.

**DeltaReward**
- Category: Reward
- Inputs: `float`
- Outputs: `float`
- Behavior: Computes `reward = current_value - previous_value`. Stores previous value internally. First step returns 0.0.

**BinaryReward**
- Category: Reward
- Inputs: `float`
- Outputs: `float`
- Configuration:
  - `condition`: `string` -- comparison expression (e.g., `"> 100"`, `"== 1"`)
- Behavior: Returns `+1.0` if condition is true, `-1.0` if false.

**CustomReward**
- Category: Reward
- Inputs: `float[]`
- Outputs: `float`
- Configuration:
  - `expression`: `string` -- mathematical expression using input variables `x0, x1, ...` (e.g., `"x0 * 2 - x1"`)
- Behavior: Evaluates the expression with input values bound to variables. Supports basic arithmetic operators and `abs()`, `min()`, `max()`, `clamp()`.

#### 5.5 Training Nodes

**TrainingConfig**
- Category: Training
- Outputs: `config`
- Configuration:
  - `lr`: `float` -- learning rate (default: 0.001)
  - `gamma`: `float` -- discount factor (default: 0.99)
  - `epsilon_start`: `float` (default: 1.0)
  - `epsilon_end`: `float` (default: 0.01)
  - `epsilon_decay`: `float` -- multiplicative decay per episode (default: 0.995)
  - `batch_size`: `int` (default: 32)
  - `optimizer`: `"Adam"` | `"SGD"` (default: `"Adam"`)
- Behavior: Provides hyperparameters to the training loop. No computation; purely configuration.

**ReplayBuffer**
- Category: Training
- Outputs: `config`
- Configuration:
  - `capacity`: `int` -- maximum number of transitions stored (default: 10000)
- Behavior: Configures the experience replay buffer. The actual buffer lives in the Rust training loop; this node sets its capacity.

**PolicyNode**
- Category: Training
- Inputs: `float[]` (Q-values from OutputLayer), `config` (from TrainingConfig)
- Outputs: `action`
- Configuration:
  - `strategy`: `"Epsilon-Greedy"` | `"Greedy"` | `"Softmax"` (default: `"Epsilon-Greedy"`)
- Behavior: Selects an action index based on the configured strategy and current epsilon value.

#### 5.6 Action Nodes

**ActionSpace**
- Category: Action
- Inputs: `action` (action index from PolicyNode)
- Configuration:
  - `actions`: `[{ type: string, params: object }, ...]` -- ordered list mapping index to action
- Behavior: Dispatches the selected action index to the corresponding action node (MouseClick, KeyPress, etc.).

**MouseClick**
- Category: Action
- Configuration:
  - `button`: `"left"` | `"right"` | `"middle"` (default: `"left"`)
  - `target`: `{ x: int, y: int }` -- screen coordinates
- Behavior: Performs a mouse click at the specified coordinates.

**MouseMove**
- Category: Action
- Configuration:
  - `target`: `{ x: int, y: int }` -- screen coordinates
- Behavior: Moves the mouse cursor to the specified coordinates.

**KeyPress**
- Category: Action
- Configuration:
  - `key`: `string` -- key name (e.g., `"ArrowUp"`, `"Space"`, `"a"`)
- Behavior: Simulates a key press and release.

**Delay**
- Category: Action
- Configuration:
  - `ms`: `int` -- delay in milliseconds (default: 100)
- Behavior: Pauses execution for the specified duration. Used between actions to match application timing.

#### 5.7 Monitor Nodes

**RewardChart**
- Category: Monitor
- Inputs: `metrics`
- Configuration:
  - `window_size`: `int` -- number of recent episodes to display (default: 100)
- Behavior: Renders a mini line chart inline on the canvas showing reward over episodes. Expandable to full-size overlay on double-click.

**ActionLog**
- Category: Monitor
- Inputs: `metrics`
- Configuration:
  - `max_entries`: `int` -- number of recent actions to show (default: 50)
- Behavior: Displays a scrolling log of recent actions taken by the agent, including action type, coordinates/keys, and timestamp.

**LossDisplay**
- Category: Monitor
- Inputs: `metrics`
- Configuration:
  - `window_size`: `int` -- number of recent training steps to display (default: 200)
- Behavior: Renders a mini line chart of training loss over time.

**HeatmapOverlay**
- Category: Monitor
- Inputs: `image`, `float[]`
- Configuration:
  - `opacity`: `float` (default: 0.5)
  - `color_map`: `"viridis"` | `"hot"` | `"cool"` (default: `"viridis"`)
- Behavior: Overlays a heatmap on the actual screen region corresponding to the ScreenCapture area. The float array is reshaped to match the image dimensions. Rendered as a floating transparent overlay window.

---

## 6. Port Type System

### Type Definitions

| Port Type | Rust Tensor Representation        | Visual Color | Description                    |
|-----------|-----------------------------------|--------------|--------------------------------|
| `image`   | 3D tensor (H x W x C)            | Blue         | Raw pixel data                 |
| `float[]` | 1D tensor (N)                     | Green        | Vector of floats               |
| `float`   | Scalar (1)                        | Yellow       | Single float value             |
| `int`     | Scalar (1)                        | Cyan         | Single integer value           |
| `action`  | Action index (usize)              | Orange       | Selected action identifier     |
| `config`  | Config struct (not a tensor)      | White        | Hyperparameter bundle          |
| `metrics` | Metrics struct (not a tensor)     | Teal         | Training metrics snapshot      |

### Connection Validation Rules

```
image   --> image       VALID
image   --> float[]     INVALID (use Flatten node)
float[] --> float[]     VALID
float[] --> float       INVALID (use reduction or indexing)
float   --> float       VALID
float   --> float[]     INVALID (use expansion)
action  --> action      VALID
config  --> config      VALID
metrics --> metrics     VALID
```

When the user drags an edge from an output port to an incompatible input port:
1. The edge preview line turns red.
2. A red X icon appears at the target port.
3. On release, the connection is not created.
4. A tooltip suggests the appropriate conversion node (e.g., "Use a Flatten node to convert image to float[]").

### Port Visual Encoding

Ports are rendered as small colored circles on the left (input) and right (output) edges of each node. The circle color matches the port type color from the table above. Port labels appear on hover.

---

## 7. Node Trait Interface

All nodes in the Rust engine implement the following trait:

```rust
pub trait Node: Send + Sync {
    /// Human-readable node name (e.g., "DenseLayer", "ScreenCapture").
    fn name(&self) -> &str;

    /// Declared input ports with types.
    fn input_ports(&self) -> &[Port];

    /// Declared output ports with types.
    fn output_ports(&self) -> &[Port];

    /// Forward pass: consume inputs, produce outputs.
    /// Called during both inference and training.
    fn forward(&mut self, inputs: &[Tensor]) -> Vec<Tensor>;

    /// Backward pass: receive output gradients, produce input gradients.
    /// Updates internal parameters (weights, biases) in place.
    /// No-op for nodes without learnable parameters.
    fn backward(&mut self, grads: &[Tensor]) -> Vec<Tensor>;

    /// Returns a JSON schema describing this node's configurable properties.
    /// Used by the UI property panel to render configuration controls.
    fn config_schema(&self) -> serde_json::Value;
}
```

Supporting types:

```rust
#[derive(Debug, Clone)]
pub struct Port {
    pub name: String,
    pub port_type: PortType,
}

#[derive(Debug, Clone, PartialEq)]
pub enum PortType {
    Image,
    FloatArray,
    Float,
    Int,
    Action,
    Config,
    Metrics,
}
```

---

## 8. NN Engine (Rust Sidecar)

### Module Structure

```
src/nn_engine/
    mod.rs                  -- Public API, RPC handler dispatch
    graph_compiler.rs       -- Validates and compiles UI graph JSON to executable pipeline
    tensor.rs               -- ndarray wrapper type with shape utilities
    layers/
        mod.rs
        dense.rs            -- Fully-connected layer
        conv2d.rs           -- 2D convolutional layer
        activation.rs       -- Activation functions (ReLU, Sigmoid, Tanh, Softmax, LeakyReLU)
        dropout.rs          -- Dropout layer (training-aware)
        output.rs           -- Output layer (final dense + optional activation)
    optimizer.rs            -- SGD and Adam optimizers
    training.rs             -- Background thread training loop
    replay_buffer.rs        -- Circular buffer for experience replay
    policy.rs               -- Epsilon-greedy, greedy, softmax action selection
    reward.rs               -- DeltaReward, BinaryReward, CustomReward, GoalNode keyword parser
    screen.rs               -- Screen capture, grayscale, resize, flatten
    ocr.rs                  -- Tesseract FFI wrapper
    actions.rs              -- Mouse and keyboard dispatch (OS-level input simulation)
    weights_io.rs           -- LZ4-compressed binary weight serialization
```

### Graph Compiler

The graph compiler (`graph_compiler.rs`) receives the graph definition as JSON from the renderer and produces an executable pipeline.

**Compilation steps:**

```
JSON Graph ──> Parse ──> Topological Sort ──> Validate Ports ──> Build Pipeline
                                                                       |
                                                                       v
                                                              Vec<Box<dyn Node>>
                                                              + edge connectivity map
```

1. **Parse**: Deserialize JSON into internal graph representation (nodes + edges).
2. **Topological Sort**: Order nodes so that every node's inputs are computed before it runs. Detect and reject cycles.
3. **Validate Ports**: For each edge, verify that the source output port type matches the destination input port type. Collect all validation errors and return them at once.
4. **Build Pipeline**: Instantiate each node as a `Box<dyn Node>` with its configuration. Construct an adjacency list mapping each node's output indices to downstream node input indices.

**Error reporting:**

```rust
pub enum CompileError {
    CycleDetected { involved_nodes: Vec<String> },
    TypeMismatch { edge_id: String, source_type: PortType, target_type: PortType },
    MissingConnection { node_id: String, port_name: String },
    InvalidConfig { node_id: String, field: String, message: String },
    NoOutputLayer,
    NoPolicyNode,
}
```

### Tensor Type

```rust
pub struct Tensor {
    data: ndarray::ArrayD<f32>,
}

impl Tensor {
    pub fn zeros(shape: &[usize]) -> Self;
    pub fn from_vec(data: Vec<f32>, shape: &[usize]) -> Self;
    pub fn shape(&self) -> &[usize];
    pub fn ndim(&self) -> usize;
    pub fn len(&self) -> usize;
    pub fn as_slice(&self) -> &[f32];
    pub fn as_mut_slice(&mut self) -> &mut [f32];
    pub fn reshape(&self, shape: &[usize]) -> Self;
    pub fn matmul(&self, other: &Tensor) -> Self;
    pub fn add(&self, other: &Tensor) -> Self;
    pub fn element_wise_mul(&self, other: &Tensor) -> Self;
    pub fn transpose(&self) -> Self;
    pub fn sum(&self) -> f32;
    pub fn max_index(&self) -> usize;
}
```

### Optimizer

```rust
pub enum OptimizerType {
    SGD { lr: f32 },
    Adam { lr: f32, beta1: f32, beta2: f32, epsilon: f32 },
}

pub struct Optimizer {
    optimizer_type: OptimizerType,
    // Adam state: first and second moment estimates per parameter
    m: Vec<Tensor>,  // first moment
    v: Vec<Tensor>,  // second moment
    t: usize,        // timestep
}

impl Optimizer {
    pub fn new(optimizer_type: OptimizerType) -> Self;
    pub fn step(&mut self, params: &mut [Tensor], grads: &[Tensor]);
}
```

---

## 9. Training Pipeline

### Training Loop

The training loop runs on a dedicated background thread, communicating with the main Rust thread via channels.

```
                  +---------------------------+
                  |     Background Thread      |
                  |                            |
                  |  loop {                    |
                  |    1. Observe (screen)     |
                  |    2. Forward (pipeline)   |
                  |    3. Select action        |
                  |    4. Execute action       |
                  |    5. Observe new state    |
                  |    6. Compute reward       |
                  |    7. Store transition     |
                  |    8. Train (mini-batch)   |
                  |    9. Report metrics       |
                  |   10. Decay epsilon        |
                  |    wait(speed_delay)       |
                  |  }                         |
                  +---------------------------+
```

**Detailed step breakdown:**

```
Step 1: OBSERVE
    screen.capture(region) -> raw_pixels
    preprocess: grayscale -> resize -> normalize -> flatten
    Result: state tensor (float[])

Step 2: FORWARD
    Pass state through compiled pipeline:
    state -> [DenseLayer -> DenseLayer -> OutputLayer]
    Result: Q-values (float[action_count])

Step 3: SELECT ACTION
    policy.select(q_values, epsilon, strategy)
    Epsilon-Greedy: random action with probability epsilon, argmax(Q) otherwise
    Result: action_index (usize)

Step 4: EXECUTE ACTION
    action_space.dispatch(action_index)
    Translate index to MouseClick/KeyPress/MouseMove
    Wait for action delay

Step 5: OBSERVE NEW STATE
    screen.capture(region) -> new_state
    (Same preprocessing as Step 1)

Step 6: COMPUTE REWARD
    reward_node.compute(observation_data)
    DeltaReward: current - previous
    BinaryReward: condition check -> +1/-1
    Result: reward (float)

Step 7: STORE TRANSITION
    replay_buffer.push(Transition {
        state, action, reward, next_state, done
    })

Step 8: TRAIN (if replay_buffer.len() >= batch_size)
    batch = replay_buffer.sample(batch_size)
    For each transition in batch:
        target = reward + gamma * max(Q(next_state)) if not done
        loss = MSE(Q(state)[action], target)
    Backpropagate loss through pipeline
    optimizer.step(parameters, gradients)
    Result: average loss (float)

Step 9: REPORT METRICS
    Send agent:metrics event:
    { episode, step, reward, loss, epsilon, fps }

Step 10: DECAY EPSILON
    epsilon = max(epsilon_end, epsilon * epsilon_decay)
```

### Replay Buffer

```rust
pub struct ReplayBuffer {
    buffer: VecDeque<Transition>,
    capacity: usize,
}

pub struct Transition {
    pub state: Tensor,
    pub action: usize,
    pub reward: f32,
    pub next_state: Tensor,
    pub done: bool,
}

impl ReplayBuffer {
    pub fn new(capacity: usize) -> Self;
    pub fn push(&mut self, transition: Transition);  // evicts oldest if full
    pub fn sample(&self, batch_size: usize) -> Vec<&Transition>;  // uniform random
    pub fn len(&self) -> usize;
    pub fn clear(&mut self);
}
```

### Thread Control

```rust
pub struct TrainingHandle {
    control_tx: mpsc::Sender<ControlMessage>,
    metrics_rx: mpsc::Receiver<MetricsEvent>,
    thread: JoinHandle<()>,
}

pub enum ControlMessage {
    Pause,
    Resume,
    Stop,
    SetSpeed(f32),       // fps target
    SaveWeights(PathBuf),
    LoadWeights(PathBuf),
}
```

---

## 10. Data Storage and Persistence

### File Types

| File Extension     | Purpose                        | Format                             |
|--------------------|--------------------------------|------------------------------------|
| `.keyflow`         | Project file (existing)        | JSON (includes NN graph config)    |
| `.keyflow-weights` | Trained model weights          | Binary (LZ4 compressed)           |
| `.kfdata`          | Training data (replay + state) | Binary (LZ4 compressed)           |

### Weights File Format (`.keyflow-weights`)

```
+------------------------------------------+
| Magic: "KFWT" (4 bytes)                  |
| Version: u16                             |
| Num Layers: u32                          |
+------------------------------------------+
| Layer 0:                                 |
|   Name Length: u16                        |
|   Name: UTF-8 bytes                      |
|   Num Dims: u8                           |
|   Shape: [u32; num_dims]                 |
|   Compressed Data Length: u32            |
|   LZ4 Compressed f32 Data               |
+------------------------------------------+
| Layer 1: (same structure)                |
| ...                                      |
+------------------------------------------+
| Layer N: (same structure)                |
+------------------------------------------+
| SHA-256 Checksum (32 bytes)              |
+------------------------------------------+
```

### Training Data File Format (`.kfdata`)

```
+------------------------------------------+
| Magic: "KFTD" (4 bytes)                  |
| Version: u16                             |
| Timestamp: u64 (Unix epoch seconds)      |
+------------------------------------------+
| Section: REPLAY_BUFFER (0x01)            |
|   Compressed Data Length: u32            |
|   LZ4 Compressed transitions            |
+------------------------------------------+
| Section: EPISODE_HISTORY (0x02)          |
|   Compressed Data Length: u32            |
|   LZ4 Compressed episode stats          |
+------------------------------------------+
| Section: OPTIMIZER_STATE (0x03)          |
|   Compressed Data Length: u32            |
|   LZ4 Compressed optimizer state        |
+------------------------------------------+
| SHA-256 Checksum (32 bytes)              |
+------------------------------------------+
```

### Storage Path Configuration

- Weights and training data path is user-configurable via Settings > Training Data Location.
- Default path: same directory as the `.keyflow` project file.
- Supports local paths, USB drives, and network (UNC) paths.
- Path is stored per-project in the `.keyflow` JSON file under `nn_config.weights_path`.
- If the configured path is unavailable (e.g., USB removed), the engine falls back to the project directory and logs a warning.

### Auto-Save Behavior

- Auto-save triggers every 100 episodes (configurable in TrainingConfig).
- Auto-save writes both `.keyflow-weights` and `.kfdata` files.
- Manual save via Ctrl+Shift+S writes immediately.
- On `reset_agent`, existing weight and data files are NOT deleted (user must delete manually).
- File names follow the pattern: `{project_name}.keyflow-weights` and `{project_name}.kfdata`.

---

## 11. UI and Monitoring

### Node Palette (Left Sidebar)

```
+---------------------------+
| [Search nodes...]         |
+---------------------------+
| v Input                   |
|   [=] ScreenCapture       |
|   [=] PixelSampler        |
|   [=] OCRReader           |
|   [=] ManualInput         |
+---------------------------+
| v Processing              |
|   [=] Normalize           |
|   [=] Flatten             |
|   [=] Grayscale           |
|   [=] Resize              |
+---------------------------+
| > NN                      |
+---------------------------+
| > Reward                  |
+---------------------------+
| > Training                |
+---------------------------+
| > Action                  |
+---------------------------+
| > Monitor                 |
+---------------------------+
```

- Categories are collapsible (v = expanded, > = collapsed).
- Each node entry has an icon and name.
- Search/filter bar at top filters across all categories.
- Drag a node from the palette onto the canvas to place it.

### Category Colors

| Category   | Header Color | Node Border Color |
|------------|-------------|-------------------|
| Input      | Blue        | #3B82F6           |
| Processing | Gray        | #6B7280           |
| NN         | Purple      | #8B5CF6           |
| Reward     | Gold        | #F59E0B           |
| Training   | Green       | #10B981           |
| Action     | Orange      | #F97316           |
| Monitor    | Teal        | #14B8A6           |

### Node Visual Design

```
+--[DenseLayer]--------------------+
|  Purple border                    |
|                                   |
|  (o) float[] in     out float[] (o)
|                                   |
|  neurons: 512                     |
|  activation: ReLU                 |
|                                   |
|  [###########] <-- activation     |
|  badge (during training)          |
+-----------------------------------+
```

- Port dots `(o)` are colored by type (see Port Type System).
- During training, NN nodes show an activation badge: a small bar visualization of the node's output values, updated in real time.
- Selected nodes highlight with a thicker border and show configuration in the right property panel.

### Monitor Node Rendering

Monitor nodes render their visualizations inline on the canvas:

```
+--[RewardChart]-------------------+
|  Teal border                      |
|                                   |
|  +-----------------------------+  |
|  |     *                       |  |
|  |    * *    *   *             |  |
|  |   *   *  * * * *  *        |  |
|  |  *     **     *  * *       |  |
|  +-----------------------------+  |
|  Ep 200-300    Avg: +8.3          |
+-----------------------------------+
```

- Charts update in real time during training.
- Double-click a monitor node to expand it into a larger overlay.
- HeatmapOverlay is special: it renders as a floating semi-transparent window positioned over the ScreenCapture region on the actual screen.

### Templates Menu

Accessible from the graph editor menu bar:

```
Graph > Load Template > Cookie Clicker Agent
                        Pathfinding Agent
                        XOR Classifier
```

Loading a template replaces the current graph with the template's nodes and connections. A confirmation dialog is shown if the current graph is non-empty.

---

## 12. Templates

### 12.1 Cookie Clicker Agent

**Goal**: Learn to click a cookie to maximize score.

**Graph layout:**

```
ScreenCapture ──> Grayscale ──> Resize(84x84) ──> Flatten
    |                                                 |
    |                                                 v
    |                                          DenseLayer(512, ReLU)
    |                                                 |
    |                                                 v
    |                                          DenseLayer(256, ReLU)
    |                                                 |
    |                                                 v
    |                                          OutputLayer(3)
    |                                                 |
    |                              TrainingConfig ──> PolicyNode(Epsilon-Greedy)
    |                              (lr=0.001,             |
    |                               gamma=0.99,           v
    |                               batch=32)        ActionSpace ──> MouseClick
    |
    +──> OCRReader ──> DeltaReward
                            |
    ReplayBuffer(10000)     +──> RewardChart
```

**Configuration:**
- ScreenCapture: region around the cookie and score display
- OCRReader: region over the score counter, regex `\d+`
- ActionSpace: 3 actions (click center, click left-of-center, click right-of-center)
- TrainingConfig: lr=0.001, gamma=0.99, batch_size=32, epsilon_decay=0.995

### 12.2 Pathfinding Agent

**Goal**: Navigate a character to a goal using arrow keys.

**Graph layout:**

```
ScreenCapture ──> Grayscale ──> Resize(64x64) ──> Flatten
                                                      |
                                                      v
                                               DenseLayer(256, ReLU)
                                                      |
                                                      v
                                               DenseLayer(128, ReLU)
                                                      |
                                                      v
                                               OutputLayer(4)
                                                      |
                               TrainingConfig ──> PolicyNode(Epsilon-Greedy)
                               (lr=0.0005,            |
                                gamma=0.95)           v
                                               ActionSpace ──> KeyPress

PixelSampler ──> BinaryReward
                      |
ReplayBuffer(5000)    +──> RewardChart
                      +──> LossDisplay
```

**Configuration:**
- ActionSpace: 4 actions (ArrowUp, ArrowDown, ArrowLeft, ArrowRight)
- PixelSampler: samples pixel at goal location
- BinaryReward: condition `"> 200"` (bright pixel = character reached goal)
- TrainingConfig: lr=0.0005, gamma=0.95, batch_size=32

### 12.3 XOR Classifier

**Goal**: Learn the XOR function (supervised learning, no RL loop).

**Graph layout:**

```
ManualInput ──> DenseLayer(4, Sigmoid) ──> OutputLayer(1, Sigmoid)
([0,0]->0,                                        |
 [0,1]->1,                                        v
 [1,0]->1,                                   BinaryReward
 [1,1]->0)                                        |
                                                   +──> LossDisplay
TrainingConfig                                     +──> RewardChart
(lr=0.1, epochs=1000)
```

**Configuration:**
- ManualInput: 4 data pairs for XOR truth table
- TrainingConfig: lr=0.1, optimizer=SGD, no epsilon decay (not RL)
- BinaryReward: `"== label"` (compares output to expected label)
- This template demonstrates the engine's ability to handle supervised learning, not just RL

---

## 13. Build Order

Implementation proceeds in the following order. Each step builds on the previous and produces a testable milestone.

| Phase | Step | Task                                                                  | Milestone Test                                        |
|-------|------|-----------------------------------------------------------------------|-------------------------------------------------------|
| 1     | 1    | Upgrade graph editor to interactive (XYFlow edit mode, node palette, port system, property panel) | User can drag nodes onto canvas, connect them, configure properties, undo/redo |
| 2     | 2    | Implement ScreenCapture + Flatten as pipeline to static DenseLayer + OutputLayer in Rust | Forward pass produces output tensor from screen pixels |
| 2     | 3    | Wire MouseClick action node via ActionSpace                           | Agent clicks a screen location based on network output |
| 3     | 4    | Implement training loop (forward + backprop) in Rust, verify with XOR template | XOR template converges to correct outputs within 1000 epochs |
| 3     | 5    | Add OCRReader + DeltaReward                                           | Reward signal changes when on-screen number changes    |
| 3     | 6    | Build ReplayBuffer + PolicyNode (Epsilon-Greedy)                      | Agent samples from buffer and epsilon decays over time |
| 4     | 7    | Connect all pieces for Cookie Clicker template end-to-end             | Full RL loop: observe-act-reward-train cycle running   |
| 4     | 8    | Add ConvLayer                                                         | Conv pipeline processes image input correctly           |
| 5     | 9    | Add RewardChart + LossDisplay + ActionLog monitor nodes               | Charts render and update live during training          |
| 5     | 10   | Add ManualInput + BinaryReward for XOR template                       | XOR template fully functional from template menu       |
| 6     | 11   | Package as templates with one-click load                              | All three templates load and run from menu              |

### Phase Summary

- **Phase 1** (Step 1): Graph editor infrastructure. No Rust changes.
- **Phase 2** (Steps 2--3): Minimal end-to-end forward pass. Agent can observe and act but not learn.
- **Phase 3** (Steps 4--6): Training infrastructure. Agent can learn from experience.
- **Phase 4** (Steps 7--8): Full RL agent. Cookie Clicker template works end-to-end.
- **Phase 5** (Steps 9--10): Monitoring and additional node types.
- **Phase 6** (Step 11): Templates and polish.

---

## 14. Future Work

The following items are explicitly out of scope for version 1 but are documented here as planned extensions.

### GPU Acceleration

- Replace `ndarray` backend with the `burn` crate.
- The `Node` trait and `Tensor` type are designed as abstraction boundaries; swapping the backend should not require changes to the graph compiler, training loop, or UI.
- Target: CUDA and Metal support via `burn`'s backend system.
- Estimated scope: new `tensor_gpu.rs` module, feature-flagged compilation, GPU device selection in Settings.

### Additional Node Types

- **LSTMLayer**: Recurrent layer for sequence-dependent tasks.
- **AttentionLayer**: Self-attention mechanism for transformer-style architectures.
- **BatchNorm**: Batch normalization layer.
- **PoolingLayer**: Max and average pooling for use after ConvLayer.

### Advanced Training Features

- **Target Network**: Separate frozen copy of the Q-network, updated every N episodes (standard DQN improvement).
- **Prioritized Experience Replay**: Sample transitions by TD-error magnitude instead of uniformly.
- **Multi-agent**: Multiple independent agents in the same graph, each with their own training loop.

### Model Export

- Export trained weights to ONNX format for use outside KeyFlow.
- Import pre-trained ONNX models as frozen feature extractors.

---

## Appendix A: Graph JSON Schema

The graph is serialized as JSON within the `.keyflow` project file. The following is the schema for the NN graph portion:

```json
{
  "nn_graph": {
    "nodes": [
      {
        "id": "node_001",
        "type": "DenseLayer",
        "position": { "x": 400, "y": 200 },
        "config": {
          "neurons": 512,
          "activation": "ReLU"
        }
      }
    ],
    "edges": [
      {
        "id": "edge_001",
        "source": "node_000",
        "source_port": "out",
        "target": "node_001",
        "target_port": "in"
      }
    ],
    "viewport": {
      "x": 0,
      "y": 0,
      "zoom": 1.0
    }
  },
  "nn_config": {
    "weights_path": "C:/Users/User/models/",
    "auto_save_interval": 100
  }
}
```

## Appendix B: Keyboard Shortcuts

| Shortcut         | Action                                      |
|------------------|---------------------------------------------|
| Ctrl+Z           | Undo                                        |
| Ctrl+Shift+Z     | Redo                                        |
| Delete           | Delete selected nodes/edges                 |
| Ctrl+A           | Select all nodes                            |
| Ctrl+D           | Duplicate selected nodes                    |
| Ctrl+Shift+S     | Save weights manually                      |
| Space             | Start/Pause training (toggle)               |
| Escape           | Deselect all / Cancel edge drawing          |
| Ctrl+F           | Focus search bar in node palette            |

## Appendix C: Error Codes

| Code                  | Message                                           | Recoverable |
|-----------------------|---------------------------------------------------|-------------|
| `COMPILE_CYCLE`       | Graph contains a cycle                            | Yes         |
| `COMPILE_TYPE`        | Port type mismatch on edge                        | Yes         |
| `COMPILE_MISSING`     | Required port not connected                       | Yes         |
| `COMPILE_CONFIG`      | Invalid node configuration                        | Yes         |
| `COMPILE_NO_OUTPUT`   | Graph has no OutputLayer                          | Yes         |
| `COMPILE_NO_POLICY`   | Graph has no PolicyNode                           | Yes         |
| `TRAIN_CAPTURE_FAIL`  | Screen capture failed                             | Yes         |
| `TRAIN_OCR_FAIL`      | OCR extraction failed                             | Yes         |
| `TRAIN_NAN`           | NaN detected in forward/backward pass             | No          |
| `WEIGHTS_IO_CHECKSUM` | Weight file checksum mismatch                     | No          |
| `WEIGHTS_IO_VERSION`  | Unsupported weight file version                   | No          |
| `WEIGHTS_IO_PATH`     | Weight file path not accessible                   | Yes         |
