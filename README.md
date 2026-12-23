# Fabric Studio
[![MIT License](https://img.shields.io/badge/License-MIT-green.png?color=blue)](http://opensource.org/licenses/MIT)

![Version](https://vsmarketplacebadges.dev/version/GerhardBrueckl.fabricstudio.png?&colorB=orange)
![Installs](https://vsmarketplacebadges.dev/installs/GerhardBrueckl.fabricstudio.png)
![Downloads](https://vsmarketplacebadges.dev/downloads/GerhardBrueckl.fabricstudio.png)
![Rating Short](https://vsmarketplacebadges.dev/rating-short/GerhardBrueckl.fabricstudio.png)
![Rating Short](https://vsmarketplacebadges.dev/rating-star/GerhardBrueckl.fabricstudio.png)

![Open VSX Version](https://img.shields.io/open-vsx/v/GerhardBrueckl/fabricstudio?label=Open%20VSX%20Version&color=pink)
![Open VSX Installs](https://img.shields.io/open-vsx/dt/GerhardBrueckl/fabricstudio?label=downloads&color=pink)
![Open VSX Rating](https://img.shields.io/open-vsx/rating/GerhardBrueckl/fabricstudio?label=rating&color=pink)
![Open VSX Stars](https://img.shields.io/open-vsx/stars/GerhardBrueckl/fabricstudio?label=rating&color=pink)

<p align="center">
  <a href="vscode:extension/GerhardBrueckl.fabricstudio">
    <img src="https://img.shields.io/badge/Install%20in%20VS%20Code-green?style=for-the-badge" alt="Install in VSCode">
  </a>
</p>

![Fabric Studio](./images/FabricStudio.png?raw=true "Fabric Studio")

A [VSCode](https://code.visualstudio.com/) extension for managing your Fabric tenant using the [Fabric REST API](https://learn.microsoft.com/en-us/rest/api/fabric/articles/) and modify Fabric items directly from within VSCode.

# Installation
The extensions can be installed directly from within VSCode by searching for this extension (`GerhardBrueckl.fabricstudio`) or downloaded from the official Visual Studio Code extension gallery at [Fabric Studio](https://marketplace.visualstudio.com/items?itemName=GerhardBrueckl.fabricstudio) and installed manually as `VSIX`.

# Features
- GUI to browse your workspace and artifacts - see [Workspace Browser](#workspace-browser)
- Custom FileSystemProvider for Fabric items (`fabric://`) from VSCode
  - create/update/delete
  - publish from VSCode to the Fabric Service
- Supports VSCode and [vscode.dev](https://vscode.dev) alike with all features also available in the web!
- Run arbitrary REST API calls in a notebook using [API Notebooks](#api-notebooks)
- Run Spark notebooks against a Fabric Lakehouse directly from VSCode  [Spark Notebooks](#spark-notebooks)
- Integrate Fabric GIT APIs with VSCode GIT - see [Fabric GIT Integration](#fabric-git-integration)
- Connect to remote tenants where you are invited as a guest user - see [Configuration](#configuration)
- GUI to manage Deployment Pipelines
- Hover provider for [Fabric GUIDs](#hover-provider-for-guids)
- Soon to come:

  - Integration of [Fabric GraphQL](https://learn.microsoft.com/en-us/fabric/data-engineering/api-graphql-overview) in notebooks

# Configuration
The extension supports the following VSCode settings:

|Setting|Description|Example value|
|-------|-----------|-------------|
|`fabricstudio.tenantId`|(Optional) The tenant ID of the remote tenant that you want to connect to.|A GUID, `abcd1234-1234-5678-9abcd-9d1963e4b9f5`|
|`fabricstudio.clientId`|(Optional) A custom ClientID/Application of an AAD application to use when connecting to Fabric.|A GUID, `99887766-1234-5678-9abcd-e4b9f59d1963`|
|`fabricStudio.authenticationMode`|(Optional) Whether to sign in with your user account (`User`, default) or with a service principal (`ServicePrincipal`). See [Service Principal Authentication](#service-principal-authentication).|`User` or `ServicePrincipal`|
|`fabricStudio.servicePrincipalClientId`|(Optional) The client ID (application ID) of the service principal to use if `fabricStudio.authenticationMode` is `ServicePrincipal`.|A GUID, `11223344-1234-5678-9abcd-e4b9f59d1963`|
|`fabric.workspaceFilter`|(Optional) A regex to filter workspaces by name. Only workspaces matching this regex will be shown in the Fabric Workspaces view.|`Project A\|Sales` to see only workspaces that have "Project A" or (\|) "Sales" in the name|
|`fabric.connectionFilter`|(Optional) A regex to filter connections. Only connections where the definition is matching this regex will be shown in the Fabric Studio Connections view.|```(\\.database\\.windows\\.net\|\\.dfs\\.core\\.windows\\.net)``` to see only connections to Azure SQL databases and ADLS Gen2 accounts|
|`fabric.capacityFilter`|(Optional) A regex to filter capacities. Only capacities where the definition is matching this regex will be shown in the Fabric Studio Capacities view.|```(F2\|West Europe)``` to see only capacities with SKU `F2` or are located in `West Europe`|
|`fabricstudio.itemTypeFormats`|(Optional) A list of [Fabric Item Types](https://learn.microsoft.com/en-us/rest/api/fabric/core/items/list-items?tabs=HTTP#itemtype) with an optional [Format](https://learn.microsoft.com/en-us/rest/api/fabric/articles/item-management/definitions/notebook-definition#supported-formats) as list of objects.|```[{"itemType": "Notebook", "format": "ipynb"}, {"itemType": "Report"}]```|
|`fabric.logLevel`|The log level to use for the extension. 0 = Off, 1 = Trace, 2 = Debug, 3 = Info, 4 = Warning, 5 = Error. Default is 3 (`Info`)|3|
|`fabric.iconStyle`|(Optional) Which set of icons to use for the different Fabric item types. Default is `mono`|`mono` or `color`|
|`fabricStudio.showProWorkspaces`|(Optional) Whether regular Pro workspaces without a capacity should be shown or not. This might make sense for Power BI items as you can still use the TMDL/PBIR editor of Fabric Studio. Default is `false`|`true` or `false`|

# Workspace Browser
![WorkspaceBrowser](./images/WorkspaceBrowser.png?raw=true "WorkspaceBrowser")
The workspace browser is usually the starting point for all activities. It allows you to browse through your Fabric workspaces, the individual items and sub-items and execute various action based on the current selection.
As of now, not most items are read-only but actions will be added in the future and when the Fabric REST APIs support them!

In case you have access to a lot of workspaces you can also filter them using the Workspace Filter. In addition, you can also opt in to show Pro workspaces (`fabricStudio.showProWorkspaces`) which are not assigned to a capacity to use TMDL and PBIR editor for existing Power BI items.

# API Notebooks
You can open a new Fabric notebook via the UI from the header of each treeview or by running the command **Open new Fabric Notebook** (command `FabricStudio.Item.openNewNotebook`). Fabric notebooks have the file extension `.fabnb` and will automatically open in the notebook editor.

The following features are supported by notebooks and can be used using magic tags in the first line of the cell:
- running arbitrary [REST API calls](#run-rest-api-calls-api) (magic `%api`)
- setting [variables](#using-variables-cmd) to be used in subsequent cells (magic `%cmd`)

There are also dedicated languages for each of the magics which you can also use see the rigth bottom of your notebook cell.
Next to the magic itself you can also specify a custom API endpoint for every cell right after the magic tag:

```rest
%api 
GET /workspaces
```

This overwrites the `API_PATH` set for the notebook to run DAX queries. You can now run multiple API calls against different endpoints from within the same notebook without changing the `API_PATH` every time. For example if you want to run the same query against `TEST` and `PROD` to compare results etc.

Custom API endpoints work for all magics except `%cmd` which does not interact with the API at all.

For proper visualization of the results I highly recommend to also install the [Data Table Renderers extension](https://marketplace.visualstudio.com/items?itemName=RandomFractalsInc.vscode-data-table)!

## Run REST API calls (%api)
To run a REST API call from the notebook you can simply write the following:

``` rest
METHOD endpoint
{JSON-Body}
```

For example to create a new dashboard in _My Workspace_ you can run the following command:

``` rest
POST /dashboards
{
  "name": "SalesMarketing"
}
```

The JSON-body can also be omitted, e.g. for a GET request.
Supported METHODs are `GET`, `POST`, `PUT`, `PATCH` and `DELETE`. the _endpoint_ can either be absolute (e.g. `https://api.fabric.microsoft.com/v1/workspaces`), relative to the root of the API (e.g. `/workspaces`) or relative to the path set via notebook variables `API_PATH` (e.g. `./items`) (see [Using Variables](#using-variables-cmd) below)

## Using variables (%cmd)
You can also define and use variables within the notebook. To set a variable you can use

``` bash
%cmd
MY_VARIABLE = my_value
```

Please note that variable names are note case sensitive and are converted to UPPER when you define them. However, you reference them using any casing you want.

There are some special variables that can be used to make your notebooks more generic.The main variable that needs to be set is the `API_PATH` (aliases are also `ROOT_PATH`or `API_ROOT_PATH`) to set the starting point for relative API paths:

``` bash
%cmd
SET API_PATH = /workspaces/d1f70e51-1234-1234-8e4c-55f35f9fa758
```

Relative API paths always start with `./`:

``` rest
GET ./notebooks
```

Current values of variables can be retrieved by running `SET MY_VARIABLE`.

Variables can be used via the pattern `$(<variableName>)`. Assuming the variable `My_Variable` is set to `123`:

``` dax
EVALUATE ROW("MyVariable", $(My_Variable))
```

**Note:** you can also set/get multiple variables within the same notebook cell!

### Special _cells variable
Another special variable is `_cells` which allows you to refernce the output of other cells. The full syntax is `_cells[<relativeCellIndex>]<XPathInResult>`. This variable can then be used like this:

``` bash
GET /groups
------ CELL -------
GET /groups/$(_cells[-1][2].id)/datasets
```

The first cell would return the list of all workspaces. The second cell gets the result of the previous cell (`[-1]`), and reads the `id` of the 3rd row (`[2].id`). This syntax can not only be used in the API path but anywhere in the cell, e.g. also in the body! To reference the whole output, you can also omi the `<XPathInResult>` and only use `_cells[<relativeCellIndex>]`.

This approach can also be used to simply copy settings from one Power BI object to another by first running a `GET` on the source object and then a `POST`/`PUT`/`PATCH` on the target referencing the output of the preceding `GET`. Common scenarios would be to copy users/permissions or dataset refresh schedules but there are definitely much more use-cases!

# Spark Notebooks
Fabric Studio also allows you to run Spark notebooks (`.ipynb`) against an existing Fabric Lakehouse (which acts as a Spark cluster). Whenever a Lakehouse is viewed/opened in the [Workspace Browser](#workspace-browser), a Kernel is added for that lakehouse which can then be used to run any `.ipynb` file against it. If you open a notebook directly from Fabric Studio, the notebook is automatically attached to the default-lakehouse associated with the notebook.

**Video:** [Fabric Studio Spark Notebooks](./images/Spark_Notebooks.mp4)

For this to work properly with Spark notebooks read directly from Fabric, you need to make sure that notebooks are downloaded as `.ipynb`. To enforce this, you need to configure the following VSCode setting:

```json
"fabricStudio.itemTypeFormats": [
	{
		"itemType": "Notebooks",
		"format": "ipynb"
	},
],
```

Alternatively, you can make VSCode open the Fabric notebook source files (`notebook-content.py`, `.sql`, `.scala`, `.r`) as notebooks using the setting `fabricStudio.viewNotebooksAs` = `Notebook` (default: `Plain Text`). This adds the following entries to the setting `workbench.editorAssociations` on the same level (user or workspace settings) where `fabricStudio.viewNotebooksAs` is set (user settings if it is not set at all) and removes them again when the setting is changed to `Plain Text`. If it is set to `Plain Text` in the workspace settings while the user settings use `Notebook`, the entries are overridden with `default` (text editor) in the workspace settings - they match notebooks loaded via the Fabric Studio [Custom FileSystemProvider](#custom-filesystemprovider) and notebooks in Fabric Git folders:

```json
"workbench.editorAssociations": {
	"**/workspaces/*/Notebooks/**/notebook-content.*": "fabric-spark-notebook",
	"**/*.Notebook/notebook-content.*": "fabric-spark-notebook"
}
```

You can of course also add these (or other) patterns to `workbench.editorAssociations` manually.

# Custom FileSystemProvider
The extension also provides an easy way to interact with all items hosted in Microsoft Fabric and modify their definition. You need to use a [VSCode Workspace](https://code.visualstudio.com/docs/editor/workspaces) for this to work properly.
The easiest way to configure and use the custom FileSystemProvider is to right-click the item (or parent or workspace) in the Workspace Browser and select `Edit Defintion`:
![EditDefinition](./images/EditDefinition.png?raw=true "Edit Definition")
Alternatively you can also add the path to your Fabric Workspace (or item) directly to your workspace settings file using an URI in the format of `fabric://workspaces/<workspace-guid>`:

```json
{
	"folders": [
		{
			"path": "."
		},
		{
			"uri": "fabric://workspaces/f6fb3aea-f11f-4f06-b6fa-89bac4c0fee0",
			"name": "My Fabric Workspace"
		}
	]
}
```

Once this is set up, you can browse your Fabric items as if they were local. In fact, we use the Fabric APIs to download them and cache them locally in memory for you. You can also add, modify or delete the Fabric items or modify individual definition files. As it is now like a local file system, you can also Drag&Drop or Copy&Paste between local folder structures and Fabric items or within Fabric - e.g. to copy an existing Fabric item!

Locally changed files will be displayed similar to changed items in GIT:

- green with `A` badge -> Added
- yellow with `M` badge -> Modified
- red with `D` badge -> Deleted

To publish your local changes back to Fabric, right-clicking on the Item-folder (e.g the Dataset, the Report, the Notebook, ...) and select `Publish to Fabric`.

To undo your local changes or force the reload of content from Fabric (e.g. if you changed/created a new item in the Fabric UI), you can use `Reload from Fabric` from the context menu.

# Fabric GIT Integration
If you have your Fabric workspace connected to a GIT repository, you can from now on start managing your GIT workflow from within VSCode. To do so, simply right-click the Fabric workspace and select `Manage Source Control`. This action will integrate your Fabric workspace GIT workflows into VSCode as if it were a regular repository.
![Manage-SourceControl](./images/Manage_SourceControl.png?raw=true "Manage SourceControl")
Once the GIT repository is managed via VSCode, you can stage, commit, undo your changes from within VSCode:
![SourceControl](./images/SourceControl.png?raw=true "SourceControl")

# Drag & Drop Capabilites
For usability, some items are configured for Drag & Drop.
The following matrix reflects the currently implemented source and target combinations in the extension code.

| Source item type(s) | Target item type(s) | Action | Notes |
| ------ | ------ | ------ | ----------- |
| `AdminTag`, `ItemTag`, `WorkspaceTag` | `Workspace`, `WorkspaceTags`, `(any) Item`, `ItemTags` | Apply Tag | Applies all dragged tag IDs to the target workspace via `applyTags` API. |
| `WorkspaceRoleAssignment` | `WorkspaceRoleAssignments`, `Workspace` | Add WorkspaceRoleAssignment | Adds the dragged workspace role assignment to the target workspace. |
| `GatewayRoleAssignment` | `GatewayRoleAssignments`, `Gateway` | Add GatewayRoleAssignment | Adds the dragged gateway role assignment to the target gateway. |
| `ConnectionRoleAssignment` | `ConnectionRoleAssignments`, `Connection` | Add ConnectionRoleAssignment | Adds the dragged connection role assignment to the target connection. |
| `Workspace`, `CapacityWorkspace` | `Capacity`, `CapacityWorkspaces` | Assign to Capacity | Assigns one or more dragged workspaces to the target capacity. |
| `WorkspaceFolder` (single item only), `(any) Item(s)` | `Workspace`, `WorkspaceFolder` | Move to Folder/root | Moves item(s)/folder under the dropped target folder/workspace. Source and target must be in the same workspace. If dropped on a workspace, item(s)/folder will be moved to the root of the workspace. |
| `SemanticModel`, `ItemConnection` | `Connection` | Bind Connection | Calls semantic model `bindConnection` API with target connection details. |

# Hover Provider for GUIDs
Fabric Studio adds a new Hover Provider to VSCode so whenever you hover over a GUID in any editor (e.g. a JSON file), we will check if the GUID belongs to a Fabric Item that we have previously loaded. If yes, we show the name, type and workspace of the item so you do not have to look it up yourself!

![Fabric Studio Hover Provider](./images/HoverProvider.png?raw=true "Fabric Studio Hover Provider")

## Service Principal Authentication
Instead of your user account, Fabric Studio can also connect to Fabric using a service principal (client ID + client secret):

1. Set `fabricStudio.tenantId` to the tenant of the service principal
2. Set `fabricStudio.servicePrincipalClientId` to the client ID (application ID) of the service principal
3. Set `fabricStudio.authenticationMode` to `ServicePrincipal`

On the next sign-in, Fabric Studio asks for the client secret. The secret is stored encrypted in VS Code's secret storage (it is never written to your settings). To change or remove it, run the command `FabricStudio: Sign out Service Principal` or sign out via the Accounts menu of VS Code.

Please note:
- A Fabric administrator has to enable the tenant setting *Service principals can use Fabric APIs* and the service principal needs access to the workspaces/items you want to work with
- Not all Fabric APIs support service principals - those return an error like `PrincipalTypeNotSupported`
- Service principal authentication is only supported in VS Code Desktop, not in VS Code for the Web (vscode.dev)
- Certificate-based authentication is not supported (yet)

# FAQ

**Q: I have so many workspaces and its hard to find the one I need, what can I do?**

**A:** Please check the config setting `fabricStudio.workspaceFilter` to pre-filter workspaces. The filter can also be set via the Filter-icon at the top of the treeviews. Also, every treeview (like the Fabric Workspace Browser) in VSCode is searchable by default. Simply click into the treeview and press `CTRL + ALT + F` as you would do in any other application to start a search

**Q: I have a guest account in a remote client, can I still use this extension?**

**A:** Yes! The only thing you need to do is to specify the TenantID of the remote tenant in the setting `fabricStudio.tenantId`. I would recommend to create a separate VSCode workspace in this scenario and change the setting there.

**Q: Can I use a service principal instead of my user account?**

**A:** Yes, in VS Code Desktop. Set `fabricStudio.tenantId` to the tenant of the service principal, `fabricStudio.servicePrincipalClientId` to its client ID and `fabricStudio.authenticationMode` to `ServicePrincipal`. On the next sign-in you will be asked for the client secret, which is stored encrypted in VS Code's secret storage. To change or remove the secret, run `FabricStudio: Sign out Service Principal`. Please also check the prerequisites and limitations in [Service Principal Authentication](#service-principal-authentication).

**Q: My service principal gets errors like `PrincipalTypeNotSupported`, `Unauthorized` or `Forbidden`, what is wrong?**

**A:** Please check that a Fabric administrator enabled the tenant setting *Service principals can use Fabric APIs* (and that the service principal is part of the allowed security group, if one is configured) and that the service principal has a role in the workspace you want to access. `PrincipalTypeNotSupported` means that this particular Fabric API only supports user identities - this cannot be fixed in Fabric Studio, please use your user account for these operations.

**Q: The service principal sign-in fails with `No response from 'https://login.microsoftonline.com/.../oauth2/v2.0/token' within 30 seconds`, what can I do?**

**A:** VS Code adds the certificates of your operating system's certificate store to all requests of extensions (setting `http.systemCertificates`, enabled by default). On some Windows machines, loading these certificates hangs and the request to the login endpoint never completes. If the endpoint is reachable outside of VS Code (e.g. via `Invoke-WebRequest` or `curl`), set `"http.systemCertificates": false` in your VS Code user settings and reload the window. Please note that this setting applies to all extensions - if your network uses TLS inspection with a company root certificate, requests may fail with certificate errors afterwards.

**Q: How do I switch between my user account and a service principal?**

**A:** Change the setting `fabricStudio.authenticationMode` to `User` or `ServicePrincipal`. Fabric Studio reconnects automatically with the new identity, the same happens if you change `fabricStudio.servicePrincipalClientId` or (in `ServicePrincipal` mode) `fabricStudio.tenantId`. If you change `fabricStudio.tenantId` while using your user account, please reload VSCode (`Developer: Reload Window`).

**Q: How do I sign out or sign in with a different user account?**

**A:** Click on `Fabric Studio: <your account>` in the status bar or run the command `FabricStudio: Change User` - this lets you pick a different account. You can also sign out via the Accounts menu (the person icon in the lower left corner of VSCode).

**Q: I am behind a corporate proxy and the requests fail, what can I do?**

**A:** Fabric Studio uses the proxy settings of VSCode: if `http.proxySupport` is set to `on`, the proxy configured in `http.proxy` (or the environment variables `HTTPS_PROXY`/`HTTP_PROXY`) is used. If your proxy uses its own certificates, you might also need to set `http.proxyStrictSSL` to `false`. Please note that this only applies to VSCode Desktop - in VSCode for the Web, the browser handles the proxy.

**Q: I tried to run a command from the context menue but the dropdown that appears does not contain the values I want to use. What can I do?**

**A:** Unfortunately VSCode is quite limited in the way how users can enter data (e.g. a dropdown box) and we simply display the last 10 items that the user selected or expanded. So if you e.g. want to assign a workspace to a Capacity but the list is empty (or your Capacity does not show up), please navigate the the target item in the tree view and select it once. It then should show up in the drop-down. Most of those action can also be done by using drag-and-drop - see [Drag & Drop](#drag--drop-capabilites)

**Q: I created or changed an item (e.g. in the Fabric portal) but it does not show up in the Workspace Browser, why?**

**A:** Fabric Studio caches the results of the Fabric APIs. Use the Refresh-icon at the top of the treeview to reload it. For items opened via the [Custom FileSystemProvider](#custom-filesystemprovider), use `Reload from Fabric` from the context menu.

**Q: If I edit an item definition, are my changes saved directly in Fabric?**

**A:** No. When working with the [Custom FileSystemProvider](#custom-filesystemprovider), saved files are only cached locally in memory and marked as modified (`M` badge). They are only sent to Fabric when you right-click the item folder and select `Publish to Fabric`; `Reload from Fabric` discards your local changes. As the changes live in memory only, they are lost when VSCode is closed - so publish them, or copy the files to a local folder first. JSON documents opened from the Workspace Browser (e.g. Spark Settings or a shortcut definition) are different: saving them asks whether you want to push your changes to the Fabric Service right away. Read-only documents cannot be saved at all.

**Q: Something went wrong or the extension is stuck, what can I do?**

**A:** Unfortunately this can happen, sorry! You might try to restart VSCode. If the problem persists, please open an [issue](https://github.com/gbrueckl/FabricStudio/issues) at our Git Repository. You might want to also check the dedicated VSCode Output for Fabric Studio which can reveal more information about the problem. You can also change the `fabricStudio.logLevel` to `Debug` or `Trace` for more granular information. If you open a ticket, pleaes proved this information as well.
