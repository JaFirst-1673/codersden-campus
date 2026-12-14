import React from 'react';
import { Empty } from 'antd';
import ContentArt from './ContentArt';

export default function ContentEmpty({ artwork = 'empty', compact = false, image, imageStyle, styles, ...props }) {
  if (image !== undefined) {
    return <Empty {...props} image={image} styles={{ ...styles, image: { ...imageStyle, ...styles?.image } }} />;
  }

  return (
    <Empty
      {...props}
      image={<span className="cd-empty-art" style={{ width: compact ? 40 : 64 }}><ContentArt name={artwork} /></span>}
      styles={{ ...styles, image: { height: compact ? 40 : 64, ...imageStyle, ...styles?.image } }}
    />
  );
}
