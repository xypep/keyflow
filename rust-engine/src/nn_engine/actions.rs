use crate::cancel;
use crate::input::mouse;
use crate::input::keyboard;
use serde::{Deserialize, Serialize};
use std::time::Duration;

/// Discrete action that the agent can take
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AgentAction {
    MouseClick {
        x: i32,
        y: i32,
        button: MouseButtonType,
    },
    MouseMove {
        x: i32,
        y: i32,
    },
    KeyPress {
        key: String,
    },
    Delay {
        ms: u64,
    },
    Noop,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MouseButtonType {
    Left,
    Right,
    Double,
}

/// Action space: maps action index to concrete action
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionSpace {
    pub actions: Vec<AgentAction>,
}

impl ActionSpace {
    pub fn new(actions: Vec<AgentAction>) -> Self {
        Self { actions }
    }

    pub fn size(&self) -> usize {
        self.actions.len()
    }

    /// Execute the action at the given index
    pub fn execute(&self, action_idx: usize) -> Result<(), String> {
        if action_idx >= self.actions.len() {
            return Err(format!("Action index {} out of range (size {})", action_idx, self.actions.len()));
        }
        execute_action(&self.actions[action_idx])
    }
}

/// Execute a single agent action using the existing input module
pub fn execute_action(action: &AgentAction) -> Result<(), String> {
    cancel::check()?;
    match action {
        AgentAction::MouseClick { x, y, button } => {
            match button {
                MouseButtonType::Left => {
                    mouse::move_and_click(*x, *y, mouse::MouseButton::Left, false)?;
                }
                MouseButtonType::Right => {
                    mouse::move_and_click(*x, *y, mouse::MouseButton::Right, false)?;
                }
                MouseButtonType::Double => {
                    mouse::move_and_click(*x, *y, mouse::MouseButton::Left, true)?;
                }
            }
            Ok(())
        }
        AgentAction::MouseMove { x, y } => {
            mouse::move_to(*x, *y)?;
            Ok(())
        }
        AgentAction::KeyPress { key } => {
            let vk = keyboard::parse_vk(key)?;
            keyboard::send_keystroke(vk, &[])?;
            Ok(())
        }
        AgentAction::Delay { ms } => {
            cancel::sleep(Duration::from_millis(*ms))
        }
        AgentAction::Noop => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cancel::CancelToken;
    use std::time::Instant;

    #[test]
    fn a_cancelled_agent_does_nothing_more() {
        let token = CancelToken::new();
        let _scope = cancel::enter(token.clone());
        let stopper = std::thread::spawn({
            let token = token.clone();
            move || {
                std::thread::sleep(Duration::from_millis(50));
                token.cancel();
            }
        });
        let start = Instant::now();
        assert!(execute_action(&AgentAction::Delay { ms: 60_000 }).is_err());
        assert!(start.elapsed() < Duration::from_secs(10));
        assert!(execute_action(&AgentAction::MouseMove { x: 0, y: 0 }).is_err());
        stopper.join().unwrap();
    }
}
