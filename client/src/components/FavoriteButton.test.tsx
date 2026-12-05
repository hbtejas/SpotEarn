import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock('../store/auth', () => ({ useAuth: (selector: (state: { token: null }) => unknown) => selector({ token: null }) }));
vi.mock('../lib/api', () => ({ api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() }, getErrorMessage: (error: unknown) => String(error) }));

import FavoriteButton from './FavoriteButton';

beforeEach(() => toastError.mockClear());

test('favorite button prompts unauthenticated users instead of calling the API', async () => {
  const user = userEvent.setup();
  render(<FavoriteButton spotId="spot-1" />);
  const button = screen.getByRole('button', { name: /save/i });
  expect(button).toHaveTextContent('Save');
  await user.click(button);
  expect(toastError).toHaveBeenCalledWith('Log in to save this parking spot.');
});
