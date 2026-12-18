use crate::{
    center::Profile,
    config::{AppConfig, BackendKind, OpenAiConfig},
    vault, AppState,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{State, WebviewWindow};
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub provider: String,
    pub base_url: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub sealed: String,
    #[serde(skip_serializing)]
    pub key: Option<String>,
    pub has_key: bool,
}
impl Account {
    pub(crate) fn secret(&self) -> Result<String, String> {
        if self.sealed.is_empty() {
            Ok(String::new())
        } else {
            vault::reveal(&self.sealed)
        }
    }
    fn set_key(&mut self, k: &str) -> Result<(), String> {
        self.sealed = if k.is_empty() {
            String::new()
        } else {
            vault::seal(k)?
        };
        self.has_key = !self.sealed.is_empty();
        Ok(())
    }
}
pub fn settings_only(w: &WebviewWindow) -> Result<(), String> {
    if w.label() != "settings" {
        return Err("仅可在设置页操作".into());
    }
    Ok(())
}
impl AppConfig {
    pub fn public_config(&self) -> Self {
        let mut v = self.clone();
        for a in &mut v.center.accounts {
            a.sealed.clear();
            a.key = None;
        }
        v.openai.api_key.clear();
        for p in &mut v.center.profiles {
            p.api.api_key.clear();
        }
        v
    }
    pub fn migrate_models(&mut self) -> Result<bool, String> {
        let c = &mut self.center;
        if c.unified {
            return Ok(false);
        }
        if c.default_model.is_empty() {
            c.default_model = if self.backend == BackendKind::Doubao {
                "doubao"
            } else {
                "open_ai_compatible"
            }
            .into()
        }
        let legacy = std::mem::take(&mut self.openai);
        let orig = OpenAiConfig::default();
        if !legacy.api_key.is_empty()
            || orig.base_url != legacy.base_url
            || orig.model != legacy.model
            || c.default_model == "open_ai_compatible"
            || c.routes.values().any(|v| v == "open_ai_compatible")
        {
            c.profiles.insert(
                0,
                Profile {
                    id: "open_ai_compatible".into(),
                    name: legacy.model.clone(),
                    vision: c.legacy_vision,
                    api: legacy,
                    ..Default::default()
                },
            );
        }
        c.order = vec!["doubao".into()];
        for p in &mut c.profiles {
            p.account = uuid::Uuid::new_v4().to_string();
            let mut account = Account {
                id: p.account.clone(),
                base_url: std::mem::take(&mut p.api.base_url),
                ..Default::default()
            };
            account.set_key(&std::mem::take(&mut p.api.api_key))?;
            c.accounts.push(account);
            c.order.push(p.id.clone());
        }
        c.unified = true;
        Ok(true)
    }
    pub fn bind_accounts(&mut self, old: &Self) -> Result<(), String> {
        let c = &mut self.center;
        if !c.unified
            || !self.openai.api_key.is_empty()
            || c.profiles.iter().any(|p| !p.api.api_key.is_empty())
        {
            return Err("配置格式有误".into());
        }
        let mut ids = std::collections::HashSet::from(["doubao".to_string()]);
        for p in &c.profiles {
            if p.id.is_empty()
                || !ids.insert(p.id.clone())
                || !c.accounts.iter().any(|a| a.id == p.account)
            {
                return Err("模型或账号标识无效".into());
            }
        }
        if !ids.contains(&c.default_model) || c.disabled.contains(&c.default_model) {
            return Err("请先更换默认模型".into());
        }
        self.backend = if c.default_model == "doubao" {
            BackendKind::Doubao
        } else {
            BackendKind::OpenAiCompatible
        };
        c.accounts
            .retain(|a| c.profiles.iter().any(|p| p.account == a.id));
        let mut seen = std::collections::HashSet::new();
        for a in &mut c.accounts {
            if a.id.is_empty() || !seen.insert(a.id.clone()) {
                return Err("账号标识无效".into());
            }
            let prev = old.center.accounts.iter().find(|v| v.id == a.id);
            let changed = prev.is_some_and(|v| v.base_url != a.base_url);
            if prev.is_none() || changed {
                validate_url(&a.base_url)?;
            }
            if let Some(k) = a.key.take() {
                if changed && !k.is_empty() && prev.unwrap().secret()? == k {
                    return Err("地址变更后不能沿用原密钥".into());
                }
                a.set_key(&k)?;
            } else if changed {
                return Err("请清空旧密钥或输入新密钥".into());
            } else {
                a.sealed = prev.map(|v| v.sealed.clone()).unwrap_or_default();
                a.has_key = !a.sealed.is_empty();
            }
        }
        Ok(())
    }
}
fn validate_url(base: &str) -> Result<(), String> {
    let u = url::Url::parse(base).map_err(|_| "接口地址无效")?;
    if !matches!(u.scheme(), "https" | "http")
        || u.host().is_none()
        || !u.username().is_empty()
        || u.password().is_some()
        || u.query().is_some()
        || u.fragment().is_some()
    {
        return Err("请填写 HTTP 或 HTTPS 接口地址，不含凭据、查询参数或片段".into());
    }
    Ok(())
}
#[tauri::command]
pub fn reveal_model_key(
    window: WebviewWindow,
    state: State<'_, AppState>,
    id: String,
) -> Result<String, String> {
    settings_only(&window)?;
    state
        .config
        .lock()
        .unwrap()
        .center
        .accounts
        .iter()
        .find(|a| a.id == id)
        .ok_or("账号不存在")?
        .secret()
}
#[tauri::command]
pub async fn model_request(
    window: WebviewWindow,
    state: State<'_, AppState>,
    account: String,
    base_url: String,
    key: Option<String>,
    model: Option<String>,
) -> Result<Value, String> {
    settings_only(&window)?;
    validate_url(&base_url)?;
    let existing = state
        .config
        .lock()
        .unwrap()
        .center
        .accounts
        .iter()
        .find(|a| a.id == account)
        .cloned();
    let token = match (key, existing) {
        (Some(k), Some(a)) if !k.is_empty() && a.base_url != base_url && a.secret()? == k => {
            return Err("请勿在新地址使用原密钥".into())
        }
        (Some(k), _) => k,
        (None, Some(a)) if a.base_url == base_url => a.secret()?,
        (None, Some(_)) => return Err("请确认服务地址和密钥".into()),
        _ => String::new(),
    };
    request(&base_url, &token, model).await
}
async fn request(base: &str, token: &str, model: Option<String>) -> Result<Value, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "网络初始化失败")?;
    let root = base
        .trim_end_matches('/')
        .trim_end_matches("/chat/completions");
    let mut req = if let Some(id) = model.as_ref() {
        client.post(format!("{root}/chat/completions")).json(&json!({"model":id,"messages":[{"role":"user","content":"Reply only OK"}],"stream":false,"max_tokens":16}))
    } else {
        client.get(format!("{root}/models"))
    };
    if !token.is_empty() {
        req = req.bearer_auth(token);
    }
    let response = req.send().await.map_err(|e| {
        if e.is_timeout() {
            "连接超时"
        } else {
            "连接失败，请检查接口地址和网络"
        }
    })?;
    if !response.status().is_success() {
        return Err(match response.status().as_u16() {
            401 | 403 => "密钥无效或无访问权限".into(),
            404 => "模型或接口不存在".into(),
            429 => "请求受限或额度不足".into(),
            n => format!("服务返回 HTTP {n}"),
        });
    }
    let v: Value = response.json().await.map_err(|_| "服务未返回有效 JSON")?;
    if model.is_some() {
        if v["choices"][0]["message"].is_object() {
            return Ok(Value::Null);
        }
        return Err("未收到有效的对话响应".into());
    }
    let rows = v["data"]
        .as_array()
        .ok_or("不支持获取模型，请手动输入模型 ID")?;
    let list:Vec<Value>=rows.iter().filter_map(|r|{
  let id=r["id"].as_str()?;
  let cap=&r["capabilities"];
  let vision=cap["vision"].as_bool().or_else(||r["architecture"]["input_modalities"].as_array().map(|m|m.iter().any(|x|x=="image")));
  Some(json!({"id":id,"vision":vision,"thinking":cap["reasoning"].as_bool(),"stream":cap["streaming"].as_bool()}))
 }).collect();
    Ok(Value::Array(list))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migrate_and_round_trip() {
        let mut cfg = AppConfig::default();
        cfg.openai.api_key = "test-only-key".into();
        cfg.center
            .routes
            .insert("ask".into(), "open_ai_compatible".into());
        cfg.center.profiles.push(Profile {
            id: "extra".into(),
            api: cfg.openai.clone(),
            ..Default::default()
        });
        assert!(cfg.migrate_models().unwrap());
        assert!(!cfg.migrate_models().unwrap());
        assert_eq!(cfg.center.accounts.len(), 2);
        let json = serde_json::to_string(&cfg).unwrap();
        #[cfg(windows)]
        assert!(!json.contains("test-only-key"));
        let saved: AppConfig = serde_json::from_str(&json).unwrap();
        let mut next = saved.public_config();
        assert!(!serde_json::to_string(&next).unwrap().contains("sealed"));
        next.bind_accounts(&saved).unwrap();
        let mut request = next.clone();
        request.prepare_task("ask", false, String::new()).unwrap();
        assert_eq!(request.openai.api_key, "test-only-key");
        next.center.disabled.push("open_ai_compatible".into());
        assert!(next.prepare_task("ask", false, String::new()).is_err());
        next.center.disabled.clear();
        next.center.profiles.remove(0);
        next.bind_accounts(&saved).unwrap();
        assert_eq!(next.center.accounts.len(), 1);
        assert!(next.prepare_task("ask", false, String::new()).is_err());
    }

    #[test]
    fn preserve_shared_key_and_reject_unsafe_edits() {
        let mut cfg = AppConfig::default();
        cfg.openai.api_key = "synthetic".into();
        cfg.migrate_models().unwrap();
        let mut next = cfg.public_config();
        let mut second = next.center.profiles[0].clone();
        second.id = "second".into();
        next.center.profiles.push(second);
        next.bind_accounts(&cfg).unwrap();
        next.center.profiles.remove(0);
        next.bind_accounts(&cfg).unwrap();
        assert_eq!(next.center.accounts[0].secret().unwrap(), "synthetic");
        next.center.accounts[0].base_url = "https://example.invalid/v1".into();
        assert!(next.bind_accounts(&cfg).is_err());
        next.center.accounts[0].key = Some("new-key".into());
        next.bind_accounts(&cfg).unwrap();
        assert_eq!(next.center.accounts[0].secret().unwrap(), "new-key");
        next.center.disabled.push(next.center.default_model.clone());
        assert!(next.bind_accounts(&cfg).is_err());
    }

    #[tokio::test]
    async fn local_model_endpoints() {
        use std::{
            io::{Read, Write},
            net::TcpListener,
        };
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}/v1", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            for (prefix, status, body) in [
                (
                    "GET /v1/models",
                    "200 OK",
                    r#"{"data":[{"id":"abc","capabilities":{"vision":true,"streaming":false}}]}"#,
                ),
                (
                    "POST /v1/chat/completions",
                    "200 OK",
                    r#"{"choices":[{"message":{"content":"OK"}}]}"#,
                ),
                ("GET /v1/models", "401 Unauthorized", "synthetic-secret"),
            ] {
                let (mut conn, _) = listener.accept().unwrap();
                let mut buf = [0; 4096];
                let n = conn.read(&mut buf).unwrap();
                let line = String::from_utf8_lossy(&buf[..n]);
                assert!(line.starts_with(prefix));
                write!(
                    conn,
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        let list = request(&base, "", None).await.unwrap();
        assert_eq!(list[0]["vision"], true);
        assert_eq!(list[0]["stream"], false);
        request(&base, "", Some("abc".into())).await.unwrap();
        assert!(!request(&base, "", None)
            .await
            .unwrap_err()
            .contains("synthetic"));
        server.join().unwrap();
    }
}
