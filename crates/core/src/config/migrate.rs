//! 连接库结构迁移（CMP-011）。
//!
//! Ref: DD-0001 4.1.5 关键流程第 1 条、7.3 TP-003
//!
//! 只做「旧结构 → 新结构」的逐级补字段，不猜测业务数据；未知键原样保留。
//! 版本高于当前时不属于迁移范畴，由仓储层报 `E-CFG-001` 并保持只读。

use serde_json::{json, Map, Value};

use crate::error::{AppError, ErrorCode};

use super::model::CURRENT_SCHEMA_VERSION;

/// 把 `from` 版本的结构逐级迁移到当前版本。
pub fn migrate(value: Value, from: u32) -> Result<Value, AppError> {
    let mut current = from;
    let mut value = value;
    while current < CURRENT_SCHEMA_VERSION {
        value = step(value, current)?;
        current += 1;
    }
    Ok(value)
}

fn step(value: Value, from: u32) -> Result<Value, AppError> {
    match from {
        0 => v0_to_v1(value),
        _ => Err(AppError::new(ErrorCode::CfgMigrationFailed)
            .with_detail(format!("缺少 {from} → {} 的迁移步骤", from + 1))),
    }
}

/// 0 → 1：补齐 `schema_version`、分组排序与连接新增字段。
fn v0_to_v1(value: Value) -> Result<Value, AppError> {
    let mut object = into_object(value)?;
    object.insert("schema_version".to_owned(), json!(1));
    ensure_array(&mut object, "groups");
    ensure_array(&mut object, "connections");

    let groups = object
        .get_mut("groups")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| broken("groups 必须是数组"))?;
    for (index, group) in groups.iter_mut().enumerate() {
        let group = as_object(group)?;
        group.entry("parent_id").or_insert(Value::Null);
        group.entry("order").or_insert(json!(index as i64));
        group.entry("collapsed").or_insert(json!(false));
    }

    let connections = object
        .get_mut("connections")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| broken("connections 必须是数组"))?;
    for (index, connection) in connections.iter_mut().enumerate() {
        let connection = as_object(connection)?;
        connection.entry("group_id").or_insert(Value::Null);
        connection.entry("color").or_insert(Value::Null);
        connection.entry("note").or_insert(Value::Null);
        connection.entry("tunnels").or_insert(json!([]));
        connection.entry("overrides").or_insert(json!({}));
        connection.entry("order").or_insert(json!(index as i64));
        connection.entry("last_used_at").or_insert(Value::Null);
        let created_at = connection.get("created_at").cloned().unwrap_or(json!(0));
        connection.entry("created_at").or_insert(created_at.clone());
        connection.entry("updated_at").or_insert(created_at);
        if let Some(auth) = connection.get_mut("auth").and_then(Value::as_object_mut) {
            auth.entry("password_ref").or_insert(Value::Null);
            auth.entry("key_path").or_insert(Value::Null);
            auth.entry("passphrase_ref").or_insert(Value::Null);
            auth.entry("remember").or_insert(json!(false));
        }
    }
    Ok(Value::Object(object))
}

fn into_object(value: Value) -> Result<Map<String, Value>, AppError> {
    match value {
        Value::Object(object) => Ok(object),
        _ => Err(broken("顶层必须是对象")),
    }
}

fn as_object(value: &mut Value) -> Result<&mut Map<String, Value>, AppError> {
    value
        .as_object_mut()
        .ok_or_else(|| broken("数组项必须是对象"))
}

fn ensure_array(object: &mut Map<String, Value>, key: &str) {
    if !object.get(key).is_some_and(Value::is_array) {
        object.insert(key.to_owned(), json!([]));
    }
}

fn broken(reason: &str) -> AppError {
    AppError::new(ErrorCode::CfgMigrationFailed).with_detail(format!("迁移失败：{reason}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_fill_defaults_when_migrating_from_zero() {
        let legacy = json!({
            "groups": [{ "id": "g1", "name": "生产" }],
            "connections": [{
                "id": "c1",
                "name": "web",
                "host": "10.0.0.1",
                "port": 22,
                "user": "root",
                "auth": { "kind": "password" }
            }]
        });

        let migrated = migrate(legacy, 0).expect("迁移应成功");
        assert_eq!(migrated["schema_version"], 1);
        assert_eq!(migrated["groups"][0]["order"], 0);
        assert_eq!(migrated["groups"][0]["collapsed"], false);
        assert_eq!(migrated["connections"][0]["order"], 0);
        assert_eq!(migrated["connections"][0]["tunnels"], json!([]));
        assert_eq!(migrated["connections"][0]["auth"]["remember"], false);
    }

    #[test]
    fn should_keep_unknown_keys() {
        let legacy = json!({
            "schema_version": 0,
            "future_field": { "keep": true },
            "groups": [],
            "connections": []
        });
        let migrated = migrate(legacy, 0).expect("迁移应成功");
        assert_eq!(migrated["future_field"]["keep"], true);
    }

    #[test]
    fn should_fail_when_root_is_not_object() {
        let error = migrate(json!([]), 0).expect_err("应失败");
        assert_eq!(error.code, "E-CFG-001");
    }
}
