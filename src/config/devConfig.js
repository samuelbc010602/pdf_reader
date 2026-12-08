// Set to true to develop with a fake logged-in user and prefilled state.
// Only ever active in `npm run dev`: a production build ignores it.
const DEV_MODE_ENABLED = false;
export const DEV_MODE = import.meta.env.DEV && DEV_MODE_ENABLED;

export const DEV_USER = {
  id: 1,
  name: "123",
  mail: "123@gmail.com",
};

export const DEV_INITIAL_STATE = {
  page: "editor",

  signMethod: "eid",

  signers: [
    {
      name: "John Doe",
      mail: "s.b.cadell@gmail.com",
    }
  ],

  orderingMatters: true,
  signSamePdf: true,
  waitForPdfApproval: true,
};