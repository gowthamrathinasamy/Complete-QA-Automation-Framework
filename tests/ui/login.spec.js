const { test } = require("../../fixtures/test");
const { getUsers } = require("../../utils/excelReader");

for (const user of getUsers()) {
  test(
    `login ${user.username} expects ${user.expected}`,
    { tag: ["@ui", "@smoke"] },
    async ({ loginPage }) => {
      await loginPage.goto();
      await loginPage.login(user.username, user.password);

      if (user.expected === "success") {
        await loginPage.expectAuthenticated(user.landing);
      } else if (user.expected === "locked") {
        await loginPage.expectLockedOut();
      } else {
        await loginPage.expectRejected();
      }
    },
  );
}
