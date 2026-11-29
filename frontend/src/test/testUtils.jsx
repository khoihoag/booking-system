import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProvider } from '../context/AppContext';
import { ToastContainer } from '../components/common/ToastContainer';

export function renderWithApp(ui, { route = '/' } = {}) {
  return render(
    <AppProvider>
      <ToastContainer />
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AppProvider>,
  );
}
