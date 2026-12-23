**DOTr HRIS 1.7.0**

**What's new**

**Tags for Plantilla Employees and COS/JO records**
* You can now create colored tags and apply them to employee records.
* Tags are shared between all users. Everyone sees the same tag list, and a tag added or removed by one user shows for every user.
* Renaming or deleting a tag changes it for all users.
* Tags are now included in **Roles and Permissions**. Admins can grant or remove tag access per user in User Account Management.
* Standard users can create and apply tags. Renaming, recoloring, and deleting tags is for admins.
* A new Tags column in the Plantilla Employees and COS/JO lists shows up to three colored dots per record. Hover over the dots to see the full tag names.
* Click the dots, or the plus sign in an empty Tags cell, to open the tag picker and apply or remove tags.
* Tag names and colors appear as chips in the employee and contract profile headers.
* You can apply a tag to many records at once. Select the records, then choose **Tag** in the action bar.
* Use the **Tags** filter to show only records that have all the selected tags.
* In the tag picker, use the search box to find a tag by name, and **Uncheck all** to remove every checked tag at once.
* In **Manage tags**, you can now search the tag list, add a new tag, and use **Delete all tags**. Deleting all tags asks for your Application Lock first.

**Position Management**
* **Add Position** can now create a new position title. Choose **New position title** and enter the title and its position code. Existing titles still come from the dropdown.
* A new title is created together with the plantilla item. A duplicate title is refused.

**Fixed**
* The selection bar on the Service Record table now floats at the bottom of the screen instead of sitting above the table.
* The gap between the tag dots and the row numbers in the employee and COS/JO lists is smaller.
* The **New tag** button in the tag picker no longer shrinks when the list is long.
* Clicking outside a row menu or tag popup no longer opens the record or button behind it.

**Before you update**
* Install the server setup on the server PC first, then the client setup on the other PCs.
* After the update, restart the HRIS backend service. This adds the new tag tables to the database automatically.
* Check Settings → System → Configuration and confirm the last migration is `migrate_personnel_tags.js`.

**Known issues**
* The Tags column is shown only in the active Plantilla Employees and COS/JO lists. Archived and trashed records do not show tags yet.

**Installers**
* `DOTr-HRIS-Setup-Server-1.7.0.exe` (454,292,568 bytes, `sha256:C9FFF0CE8B7A8A4FF736AC87D81B4BCED97C8408848E64EB69D7A3C5A3B96B78`)
* `DOTr-HRIS-Client-Setup-1.7.0.exe` (284,640,392 bytes, `sha256:8FD6248FF97EE61DF61F85697813BBD7A11EA9FE59DD10BEA57B60248D00E16E`)

<!--
Release-day checklist:
1. DONE - version is 1.7.0 in package.json, package-lock.json and both .iss files (hris.iss, hris-client.iss).
2. DONE - npm run installer:build (server) and npm run installer:build:client (private keyed, then public key-free) passed.
3. DONE - installer names, sizes and SHA-256 above are the built files.
4. Publish: gh release create v1.7.0 ... --notes-file release-notes-1.7.0.md
5. Publish the stable release and mark it Latest.
-->
