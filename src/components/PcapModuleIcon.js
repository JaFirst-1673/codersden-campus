import React from 'react';
import { AppstoreOutlined, FontSizeOutlined, ApartmentOutlined } from '@ant-design/icons';
import { SafetyOutlined, CodeOutlined } from '../theme/outlinedIcons';

const moduleIcons = {
  1: AppstoreOutlined,
  2: SafetyOutlined,
  3: FontSizeOutlined,
  4: ApartmentOutlined,
  5: CodeOutlined,
};

export default function PcapModuleIcon({ module }) {
  const Icon = moduleIcons[module] || CodeOutlined;
  return <span className="pcap-module-icon" data-pcap-module={module} aria-hidden="true"><Icon /></span>;
}
