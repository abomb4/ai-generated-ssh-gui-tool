//! 分组树维护（CMP-011）。
//!
//! Ref: DD-0001 4.1.5、3.1 `Group`、3.4「集合顺序」、TP-005/TP-050
//!
//! 分组用 `parent_id` 表达父子，层级不限。同级顺序由 `order` 决定，
//! 每次结构变更后统一重排为 0..n，避免出现空洞与重复。

use super::model::Group;

/// 直接子分组，按 `(order, name)` 升序。
pub fn sorted_children(groups: &[Group], parent: Option<&str>) -> Vec<Group> {
    let mut children: Vec<Group> = groups
        .iter()
        .filter(|group| group.parent_id.as_deref() == parent)
        .cloned()
        .collect();
    children.sort_by(|left, right| {
        left.order
            .cmp(&right.order)
            .then_with(|| left.name.cmp(&right.name))
    });
    children
}

/// 把 `parent` 下的直接子分组重排为 0..n。
pub fn renumber(groups: &mut [Group], parent: Option<&str>) {
    let ordered = sorted_children(groups, parent);
    for (index, child) in ordered.iter().enumerate() {
        if let Some(target) = groups.iter_mut().find(|group| group.id == child.id) {
            target.order = index as i64;
        }
    }
}

/// 下一个可用的排序值。
pub fn next_order(groups: &[Group], parent: Option<&str>) -> i64 {
    sorted_children(groups, parent).len() as i64
}

/// `candidate` 是否是 `ancestor` 的子孙（不含自身）。
pub fn is_descendant(groups: &[Group], candidate: &str, ancestor: &str) -> bool {
    let mut current = groups
        .iter()
        .find(|group| group.id == candidate)
        .and_then(|group| group.parent_id.clone());
    let mut guard = 0usize;
    while let Some(id) = current {
        if id == ancestor {
            return true;
        }
        guard += 1;
        if guard > groups.len() + 1 {
            return true;
        }
        current = groups
            .iter()
            .find(|group| group.id == id)
            .and_then(|group| group.parent_id.clone());
    }
    false
}

/// 分组及其全部子孙的标识。
pub fn subtree_ids(groups: &[Group], root: &str) -> Vec<String> {
    let mut ids = vec![root.to_owned()];
    let mut cursor = 0usize;
    while cursor < ids.len() {
        let parent = ids[cursor].clone();
        for group in groups {
            if group.parent_id.as_deref() == Some(parent.as_str()) && !ids.contains(&group.id) {
                ids.push(group.id.clone());
            }
        }
        cursor += 1;
    }
    ids
}

#[cfg(test)]
mod tests {
    use super::*;

    fn group(id: &str, parent: Option<&str>, name: &str, order: i64) -> Group {
        Group {
            id: id.to_owned(),
            name: name.to_owned(),
            parent_id: parent.map(str::to_owned),
            order,
            collapsed: false,
        }
    }

    #[test]
    fn should_sort_by_order_then_name() {
        let groups = vec![
            group("b", None, "beta", 1),
            group("a", None, "alpha", 0),
            group("c", None, "alpha", 1),
        ];
        let children = sorted_children(&groups, None);
        let names: Vec<&str> = children.iter().map(|group| group.name.as_str()).collect();
        assert_eq!(names, vec!["alpha", "alpha", "beta"]);
    }

    #[test]
    fn should_renumber_siblings_without_gaps() {
        let mut groups = vec![
            group("a", None, "a", 7),
            group("b", None, "b", 3),
            group("c", Some("a"), "c", 9),
        ];
        renumber(&mut groups, None);
        assert_eq!(groups[1].order, 0); // b 原 order 3 < a 原 order 7
        assert_eq!(groups[0].order, 1);
        assert_eq!(groups[2].order, 9, "子级不参与父级重排");
    }

    #[test]
    fn should_detect_descendant() {
        let groups = vec![
            group("a", None, "a", 0),
            group("b", Some("a"), "b", 0),
            group("c", Some("b"), "c", 0),
            group("d", None, "d", 1),
        ];
        assert!(is_descendant(&groups, "c", "a"));
        assert!(!is_descendant(&groups, "d", "a"));
        assert!(!is_descendant(&groups, "a", "a"));
    }

    #[test]
    fn should_collect_subtree() {
        let groups = vec![
            group("a", None, "a", 0),
            group("b", Some("a"), "b", 0),
            group("c", Some("b"), "c", 0),
            group("d", None, "d", 1),
        ];
        let mut ids = subtree_ids(&groups, "a");
        ids.sort();
        assert_eq!(ids, vec!["a", "b", "c"]);
    }
}
