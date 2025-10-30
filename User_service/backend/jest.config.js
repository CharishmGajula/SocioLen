// export default {
//   testEnvironment: "node",
//   testMatch: ["**/__tests__/**/*.test.js"],
//   clearMocks: true,
//   transform: {}, // no Babel/TS transforms; add later if needed
// };


// jest.config.js
export default {
  testEnvironment: "node",
  testMatch: ["**/__tests__/**/*.test.js"],
  clearMocks: true,
  transform: {},
  reporters: ["default", "<rootDir>/reporters/terminalTableReporter.cjs"],
};
