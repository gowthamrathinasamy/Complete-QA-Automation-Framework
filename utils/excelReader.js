import * as XLSX from "xlsx";
export function getUsers()
{
    const workBook = XLSX.readFile("test-data/loginData/NovaShop_Users.xlsx");
    const sheet = workBook.Sheets[workBook.SheetNames[0]];
    const users = XLSX.utils.sheet_to_json(sheet);
    return users;
}