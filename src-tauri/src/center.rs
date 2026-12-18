use crate::config::{AppConfig, BackendKind, OpenAiConfig};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub account: String,
    pub thinking: bool,
    pub nonstream: bool,
    pub id: String,
    pub name: String,
    pub vision: bool,
    pub api: OpenAiConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Center {
    pub selection_layout: Vec<String>,
    pub capture_settings: HashMap<String, serde_json::Value>,
    pub capture_layout: Vec<String>,
    pub capture_actions: Option<Vec<String>>,
    pub unified: bool,
    pub order: Vec<String>,
    pub disabled: Vec<String>,
    pub accounts: Vec<crate::models::Account>,
    pub probes: HashMap<String, serde_json::Value>,
    pub profiles: Vec<Profile>,
    pub default_model: String,
    pub routes: HashMap<String, String>,
    pub prompts: HashMap<String, String>,
    pub legacy_vision: bool,
    pub record: bool,
    pub days: u32,
}

impl Default for Center {
    fn default() -> Self {
        Self {
            selection_layout: Vec::new(),
            capture_settings:HashMap::new(),
            capture_layout: Vec::new(),
            capture_actions: None,
            unified: false,
            order: vec![],
            disabled: vec![],
            accounts: vec![],
            probes: HashMap::new(),
            profiles: vec![],
            default_model: String::new(),
            routes: HashMap::new(),
            prompts: HashMap::new(),
            legacy_vision: true,
            record: true,
            days: 30,
        }
    }
}

impl AppConfig {
    pub fn prepare_task(
        &mut self,
        action: &str,
        image: bool,
        base: String,
    ) -> Result<String, String> {
        let task = if image && action == "ask" {
            "image_ask"
        } else {
            action
        };
        let c = &self.center;
        let id = c
            .routes
            .get(task)
            .filter(|v| !v.is_empty())
            .unwrap_or(&c.default_model);
        if c.disabled.contains(id) {
            return Err("工具绑定的模型已停用，请重新启用或手动切换模型".into());
        }
        match id.as_str() {
            "" if !c.unified => (), // Original default, including pre-upgrade API settings.
            "doubao" => self.backend = BackendKind::Doubao,
            "open_ai_compatible" if !c.unified => self.backend = BackendKind::OpenAiCompatible,
            _ => {
                let profile = c
                    .profiles
                    .iter()
                    .find(|p| p.id == *id)
                    .ok_or("模型已移除，请在划词工具或截图工具中重新选择")?;
                if image && !profile.vision {
                    return Err("当前模型仅支持文字，请为图片任务选择支持图片的模型".into());
                }
                self.backend = BackendKind::OpenAiCompatible;
                self.openai = profile.api.clone();
                if c.unified {
                    let account = c
                        .accounts
                        .iter()
                        .find(|a| a.id == profile.account)
                        .ok_or("模型账号不存在")?;
                    self.openai.base_url = account.base_url.clone();
                    self.openai.api_key = account.secret()?;
                    self.nonstream = profile.nonstream;
                    self.thinking = profile.thinking;
                }
            }
        }
        if image
            && !c.unified
            && (id.is_empty() || id == "open_ai_compatible")
            && self.backend == BackendKind::OpenAiCompatible
            && !c.legacy_vision
        {
            return Err("原有兼容 API 仅支持文字，请为图片任务选择支持图片的模型".into());
        }
        Ok(["global", task]
            .iter()
            .filter_map(|key| c.prompts.get(*key))
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .chain(std::iter::once(base.as_str()))
            .collect::<Vec<_>>()
            .join("\n\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migration_and_routes() {
        let mut v = serde_json::to_value(AppConfig::default()).unwrap();
        v.as_object_mut().unwrap().remove("center");
        v["openai"]["model"] = "legacy".into();
        v["backend"] = "open_ai_compatible".into();
        let mut cfg: AppConfig = serde_json::from_value(v).unwrap();
        assert_eq!(cfg.center.days, 30);
        assert_eq!(cfg.prepare_task("ask", false, "q".into()).unwrap(), "q");
        assert_eq!(cfg.openai.model, "legacy");
        cfg.center.profiles.push(Profile {
            id: "test".into(),
            name: "Test".into(),
            vision: false,
            api: OpenAiConfig::default(),
            ..Default::default()
        });
        cfg.center.default_model = "test".into();
        assert!(cfg.prepare_task("ocr_translate", true, "q".into()).is_err());
        cfg.center
            .routes
            .insert("image_ask".into(), "doubao".into());
        cfg.center
            .prompts
            .insert("image_ask".into(), "image".into());
        cfg.center.prompts.insert("global".into(), "global".into());
        assert_eq!(
            cfg.prepare_task("ask", true, "q".into()).unwrap(),
            "global\n\nimage\n\nq"
        );
        assert_eq!(cfg.backend, BackendKind::Doubao);
        cfg.prepare_task("translate", false, "q".into()).unwrap();
        assert_eq!(cfg.backend, BackendKind::OpenAiCompatible);
        assert_ne!(cfg.openai.model, "legacy");
        cfg.center.default_model = "missing".into();
        assert!(cfg.prepare_task("ask", false, "q".into()).is_err());
    }
}
