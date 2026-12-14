import React from 'react';
import { render, screen } from '@testing-library/react';
import { PortraitImage } from './CampusAvatar';

const mockRead = jest.fn();
jest.mock('../../firebaseConfig', () => ({ auth: { currentUser: { uid: 'demo' } } }));
jest.mock('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => mockRead }));

test('loads legacy portrait references through the callable and clears old images on a switch', async () => {
    const url = 'https://firebasestorage.googleapis.com/v0/b/demo/o/profile-avatars%2Fu%2Ftest.jpg?token=legacy';
    const image = 'data:image/jpeg;base64,/9j/AAAA';
    mockRead.mockResolvedValueOnce({ data: { image } });
    const { rerender: pageRerender, unmount: pageUnmount } = render(<PortraitImage alt="test" src={url} />);
    expect((await screen.findByRole('img')).getAttribute('src')).toBe(image);
    expect(mockRead).toHaveBeenCalledWith({ url });
    pageRerender(<PortraitImage alt="test" src={url + '2'} />);
    expect(screen.queryByRole('img')).toBeNull();
    pageUnmount();
});
test('keeps local previews and exported images intact', () => {
    render(<PortraitImage alt="test" src="blob:preview" />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('blob:preview');
});
