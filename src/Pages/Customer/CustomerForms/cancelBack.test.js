import cancelBack from './cancelBack';

afterEach(() => jest.restoreAllMocks());

test.each([
   [{ idx: 2 }, -1],
   [{ idx: 0 }, '/clients'],
   [null, '/clients']
])('Cancel with history state %j navigates to %p', (state, destination) => {
   jest.spyOn(window.history, 'state', 'get').mockReturnValue(state);
   const navigate = jest.fn();

   cancelBack(navigate, '/clients');

   expect(navigate.mock.calls).toEqual([[destination]]);
});
