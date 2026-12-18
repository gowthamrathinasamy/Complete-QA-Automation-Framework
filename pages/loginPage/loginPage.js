import {expect} from "@playwright/test";

export class LoginPage{
    constructor(page)
    {
        this.page=page;
        this.usernameLocator = page.locator("#username");
        this.passwordLocator = page.locator("#password");
        this.signInButtonLocator = page.getByRole("button", { name: "Sign in" });
        this.logOutButton = page.getByRole("button", { name: "Log out" });
        this.lockedUserErrorMessage = page.getByText("Sorry, this user has been locked out.")
    }

    async login(username,password) {
        await this.usernameLocator.fill(username);
        await this.passwordLocator.fill(password);
        await this.signInButtonLocator.click();
        if (this.logOutButton.isVisible())
        {
        console.log (`Successfully logged in using the user ${username}`);
        }
        else(this.lockedUserErrorMessage.isVisible)
        {
        console.log (`Unable to logged in, The user - ${username} is locked`);
        }
    }

}