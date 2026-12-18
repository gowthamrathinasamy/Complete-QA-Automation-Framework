const {test,expect} = require ("@playwright/test");
const { LoginPage } = require("../../pages/loginPage/loginPage.js");
const {getUsers} = require ("../../utils/excelReader.js");

const users = getUsers();
for (const user of users)
{
test(`Login @ui @smoke ${user.username}`, async ({page}) =>
{
    const loginPage = new LoginPage(page);
    await page.goto(process.env.URL);
    await loginPage.login(user.username, user.password);
})
}