import React, { useEffect, useId, useState } from 'react';
import { Dropdown } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { adminGroups, adminPages } from './adminNavigation';
import { AuditOutlined, BulbOutlined, CustomerServiceOutlined,
  SafetyCertificateOutlined, SettingOutlined } from '../theme/outlinedIcons';
import '../styles/adminWorkspace.css';

const GROUP_ICONS = {
  teaching: BulbOutlined,
  assessment: AuditOutlined,
  pcap: SafetyCertificateOutlined,
  support: CustomerServiceOutlined,
  system: SettingOutlined,
};

const ADMIN_GROUPS_KEY = 'codersden.admin-sidebar.groups';

function readGroupChoices(groups, storageKey) {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(storageKey));
    return Object.fromEntries(groups
      .filter(({ id }) => typeof saved?.[id] === 'boolean')
      .map(({ id }) => [id, saved[id]]));
  } catch {
    return {};
  }
}

export default function AdminSidebar({ collapsed, route, icons, onItemClick, groups = adminGroups, pages = adminPages, home = '/dashboard', ariaLabel = 'Điều hướng quản trị', storageKey = ADMIN_GROUPS_KEY }) {
  const groupId = useId();
  const navigate = useNavigate();
  const activeGroup = groups.find(group => group.paths.includes(route))?.id;
  const [groupChoices, setGroupChoices] = useState(() => readGroupChoices(groups, storageKey));

  useEffect(() => {
    if (!activeGroup) return;
    setGroupChoices(previous => Object.hasOwn(previous, activeGroup) ? previous : { ...previous, [activeGroup]: true });
  }, [activeGroup]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(groupChoices));
    } catch {
      // Group choices still work for this visit when browser storage is unavailable.
    }
  }, [groupChoices, storageKey]);

  const item = path => (
    <Link className="cd-admin-menu-link" to={path} onClick={onItemClick}
      aria-label={pages[path].label} aria-current={route === path ? 'page' : undefined}
      title={collapsed ? pages[path].label : undefined}>
      {icons[path]?.icon}
      {!collapsed && <span>{pages[path].label}</span>}
    </Link>
  );

  return (
    <nav aria-label={ariaLabel} className={`cd-admin-nav${collapsed ? ' cd-admin-nav--compact' : ''}`}>
      <div className="cd-admin-nav-home">{item(home)}</div>
      {groups.map(group => {
        const active = activeGroup === group.id;
        const open = groupChoices[group.id] ?? active;
        const id = `${groupId}-${group.id}`;
        const GroupIcon = GROUP_ICONS[group.id];
        return collapsed ? (
          <Dropdown key={group.id} trigger={['click']} placement="bottomRight"
            menu={{
              selectedKeys: [route],
              onClick: ({ key }) => { navigate(key); onItemClick?.(); },
              items: group.paths.map(path => ({ key: path, icon: icons[path]?.icon, label: pages[path].label })),
            }}>
            <button type="button" className="cd-admin-group" aria-label={group.label} title={group.label} data-current={active}>
              <GroupIcon aria-hidden="true" />
            </button>
          </Dropdown>
        ) : (
          <div key={group.id}>
            <button type="button" className="cd-admin-group" aria-expanded={open} aria-controls={id} data-current={active}
              onClick={() => setGroupChoices(previous => ({ ...previous, [group.id]: !(previous[group.id] ?? active) }))}>
              <GroupIcon aria-hidden="true" />
              <span>{group.label}</span>
              <RightOutlined className="cd-admin-chevron" aria-hidden="true" />
            </button>
            <ul id={id} className="cd-admin-menu-items" hidden={!open}>
              {group.paths.map(path => <li key={path}>{item(path)}</li>)}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
