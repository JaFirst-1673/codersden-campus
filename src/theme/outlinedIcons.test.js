import { getMarkup } from '../testUtils/markup';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { HomeOutlined, SearchOutlined } from './outlinedIcons';

test('uses a scalable SVG and preserves the control’s label, ref and event handler', () => {
    const ref = React.createRef();
    const onClick = jest.fn();
    const { container } = render(<SearchOutlined ref={ref} aria-label="Tìm kiếm" onClick={onClick} />);
    const icon = screen.getByRole('img', { name: 'Tìm kiếm' });

    expect(icon).toBe(ref.current);
    expect(icon).toHaveClass('anticon');
    expect(icon).toHaveAttribute('data-koboyo-icon', 'search');
    expect(getMarkup(container, 'svg')).toHaveAttribute('width', '1em');
    icon.click();
    expect(onClick).toHaveBeenCalledTimes(1);
});

test('allows a labelled page control to hide its decorative icon from assistive technology', () => {
    render(<button>Trang chủ <HomeOutlined aria-hidden="true" /></button>);
    expect(screen.getByRole('button', { name: 'Trang chủ' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
});
