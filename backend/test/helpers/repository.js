const makeConnection = () => ({
  beginTransaction: jest.fn(),
  execute: jest.fn(),
  commit: jest.fn(),
  rollback: jest.fn(),
  release: jest.fn(),
});

const mockRows = (pool, rows = []) => pool.execute.mockResolvedValueOnce([rows]);

const assertBoundParams = (mock, params) => {
  expect(mock).toHaveBeenCalledWith(expect.any(String), params);
};

module.exports = { makeConnection, mockRows, assertBoundParams };
