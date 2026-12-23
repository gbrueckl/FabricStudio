# Change Log

**v2.34.0**:
- added setting `fabricStudio.viewNotebooksAs` (`Plain Text` (default) or `Notebook`) to open Fabric Spark notebook source files (`notebook-content.*`) from Fabric and from Fabric Git folders (`*.Notebook`) as notebooks - adds/removes the required entries in `workbench.editorAssociations` in the user or workspace settings - wherever `fabricStudio.viewNotebooksAs` is set
- fixed Spark notebook serializer not removing the comment prefix (e.g. `# ` or `-- `) of markdown cells, so `# # Heading` was shown instead of `# Heading`; the prefix is now also added again when saving
- fixed Spark notebook serializer writing internal values (`notebookLanguage`, `magic`) and empty `META {}` blocks into the notebook and cell metadata when saving
- added support for `PARAMETERS CELL` in the Spark notebook serializer - previously the parameters cell was merged into the preceding cell
- fixed cells of Spark SQL notebooks (`notebook-content.sql`) being executed as `pyspark` - the default kind is now derived from the type of the notebook, `%%` magics still override it
- fixed R notebooks being detected as Python notebooks (both use `#` for comments) - the notebook language is now taken from the cell metadata (e.g. `"language": "r"`) of the first code cell without a magic and only falls back to the comment characters / guessing from the code
- new code cells in Spark notebooks now get the `language` / `language_group` metadata of the notebook language (or of their magic) when saving; magics typed into new cells (e.g. `%%sql`) are now saved as `MAGIC` lines
- fixed Spark notebooks with non-language magics (e.g. `%%configure`) failing to open with `Cannot read properties of undefined (reading 'vscodeLanguage')` - such cells now use the notebook language
- fixed the Fabric Spark kernel for the default lakehouse of a notebook not being created when a Fabric Spark notebook (`notebook-content.*`) is opened - the kernel is now created (if it does not exist yet) and preferred for the notebook, also for notebooks that were already open when the extension started
- fixed API notebooks (`.fabnb`) saving the local file path of the notebook (`context.uri`) - only the API path and variables are saved now, a path saved by older versions is ignored

**v2.33.0**:
- added `Outbound IP Firewall Rules` and `Outbound Gateway Rules` to the `Workspace Settings` (only available if [outbound access protection](https://learn.microsoft.com/en-us/fabric/security/workspace-outbound-access-protection-overview) is enabled for the workspace)
  - IP firewall rules are listed with their type, ports and enforcement status and can be updated (via `Show Definition` and saving the file) and deleted
  - gateway rules show the default action and the allowed gateways; the rules can be updated via `Show Definition` on the folder and single gateways can be removed via `Delete`
- fixed service principal sign-in hanging forever if the token endpoint does not respond - the request now times out after 30 seconds with an error
  - added a [FAQ entry](README.md#faq) for sign-in timeouts caused by VS Code's `http.systemCertificates` setting

**v2.32.0**:
- added LLM tool `fabricStudioExecuteApiOperation` to run any Fabric API POST operation (e.g. creating items, `refreshMetadata`, `preflightMetadataSyncUpgrade`, `upgradeMetadataSync`, running jobs) - previously only operations recognized as "update" could be called
- added LLM tool `fabricStudioSetApiElements` to create or update (replace) Fabric API elements via PUT operations (e.g. OneLake data access roles, workspace network communication policies)
- added LLM tool `fabricStudioDescribeItemDefinition` which reads the definition formats and parts of an item type (e.g. Lakehouse, Notebook, SemanticModel) from the [Microsoft Learn item definition articles](https://learn.microsoft.com/en-us/rest/api/fabric/articles/item-management/definitions/item-definition-overview) - might not work in VS Code for the Web as Microsoft Learn does not allow cross-origin requests
- LLM tool `fabricStudioUpdateApiElements` now only sends `PATCH` requests
- fixed LLM API tools returning outdated values after a change - update, execute, set and delete operations now clear the cached GET requests of the changed element (also when read via another endpoint, e.g. `/lakehouses/{id}` after a change via `/items/{id}`) and its list; delete operations also clear the parent element (e.g. the workspace) so the deleted element is not listed anymore
- improved handling of long running operations (LRO):
  - polling starts fast and backs off exponentially up to the operation's `Retry-After` (max. 20s) instead of polling every 2 seconds until the operation finished
  - throttled (429), failed (5xx) and token-expired polls are retried instead of being returned as the operation's result
  - job instances (e.g. running a notebook via the LLM tools) are polled until they finished
  - timeouts and cancellations return the URL to check the operation's state later
  - operation results are not cached anymore and cached GET requests are cleared again once the operation finished
  - LLM tools cancel waiting for long running operations when the chat request is cancelled

**v2.31.0**:
- added support for service principal authentication (client ID + client secret) - see [Service Principal Authentication](README.md#service-principal-authentication)
  - set `fabricStudio.authenticationMode` to `ServicePrincipal` and configure `fabricStudio.tenantId` and `fabricStudio.servicePrincipalClientId`
  - the client secret is requested on first sign-in and stored in VS Code's secret storage - use `FabricStudio: Sign out Service Principal` to remove it
  - only supported in VS Code Desktop
- fixed an error when expanding a newly created lakehouse whose SQL endpoint is still being provisioned

**v2.30.3**:
- added a popup if a request fails because the capacity of the workspace is not active (`CapacityNotActive`) - the same message is shown at most once per minute
- fixed viewers whose API does not support updates (`OneLake Settings` of a workspace, `Published Settings`, `Staging Libraries` and `Published Libraries` of an environment) trying to publish changes via `PATCH` on save - they are now read-only
- updated running notebooks, pipelines, Spark job definitions and lakehouse table maintenance to the current job API URL format (`jobs/{jobType}/instances` instead of `jobs/instances?jobType={jobType}`)

**v2.30.2**:
- fixed saving an existing shortcut definition failing with `The requested resource could not be found` - changes are now published via the [Create Shortcut API](https://learn.microsoft.com/en-us/rest/api/fabric/core/onelake-shortcuts/create-shortcut) using `shortcutConflictPolicy=CreateOrOverwrite` ([#105](https://github.com/gbrueckl/FabricStudio/issues/105))

**v2.30.1**:
- fixed autocomplete of relative paths (`./`) in API notebooks not using the `API_PATH` of the notebook if the notebook was opened from disk or saved

**v2.30.0**:
- added `Metadata` viewer to all items in the Workspaces treeview which shows the (internal) metadata of the item (e.g. owner, creator, last modifier, capacity SKU, workload payload, artifact relations) as provided by the home cluster (`GET <home-cluster-uri>/metadata/artifacts/<itemId>`)

**v2.29.1**:
- fixed error when refreshing `Connetions` tree-view

**v2.29.0**:
- fixed publishing from a local Fabric Git folder with references to items in the same workspace - if a file contains the empty GUID (`00000000-0000-0000-0000-000000000000`), it is replaced with the target workspace ID and all `logicalId`s are replaced with the actual item IDs of the target workspace before publishing
  - `logicalId`s that cannot be found in the target workspace (e.g. not connected to Git) are mapped by item type and name using the GUID cache of the hover provider or, as a fallback, the local `.platform` files in the current VS Code workspace (scanned once per session)
  - publishing is aborted with an error if a file contains the empty GUID but no `logicalId` could be resolved
- fixed parsing of local `.platform` files also loading the definitions of all items in mounted Fabric workspaces
- reworked the Fabric virtual file system for robustness
  - fixed errors when files are opened before their item was loaded (e.g. restored editor tabs after a reload)
  - fixed reloading/publishing an item also affecting other items starting with the same name (e.g. `Sales` and `Sales2`) - this could discard unpublished changes
  - fixed changes made while a publish was in progress being marked as published - publishes of the same item now run one after the other
  - failed API calls are no longer cached as existing (empty) folders and are retried
  - deleting an item locally is only applied after it was deleted successfully in Fabric
  - fixed renaming of files/folders with special characters, renames now honor `overwrite` and are not applied partially
  - fixed renaming of items leaving the old name behind and publishing twice
  - publishing from a local folder now restores the target if the publish is aborted instead of leaving a partial definition
  - proper errors for duplicate items/folders, writing to folders and unsupported operations - without duplicate popups
  - fixed cancelling the target selection when publishing from a local folder
  - fixed workspaces with special characters in their name (e.g. `Sales (EU)`) not being found when mounted by name
  - correct file sizes and modification times so VS Code can detect conflicting changes
  - JSON editors of tree items (e.g. capacities, connections) now report failed or cancelled saves instead of silently keeping the changes
- the Fabric API specification (`swagger.json`) is no longer shipped with the extension - it is downloaded into the extension's global storage on startup if it does not exist yet (or on first use by the API completion and language model tools). This reduces the package size and also works in the web version
- removed the `OneLake` child from SQL Analytics Endpoints in the Workspaces treeview
- fixed new item type folders (e.g. `DataPipelines`) disappearing again after a refresh in a mounted Fabric workspace - the folder name is validated against the Fabric API
- fixed error popups when VS Code or other extensions probe for files like `.vscode/settings.json` or `.mcp.json` in a mounted Fabric workspace or item

**v2.28.1**:
- fixed `EROFS` error when downloading a PBIP - the save dialog could default to the filesystem root
- fixed `.platform` file not provided error when publishing an item whose definition has no `.platform` part

**v2.28.0**:
- added support for `US Government Community Cloud High (GCC High)` - thanks to [@darrenfishell](https://github.com/darrenfishell) for the [PR](https://github.com/gbrueckl/FabricStudio/pull/95)

**v2.27.1**:
- added new LLM Tool to run SQL against Lakehouses
- fixed issue when stopping/deleting Spark Livy Sessions

**v2.27.0**:
- added SQL Pool Configurations to the Workspace Settings
- added Livy Sessions to Workspace Settings
- added Csutom Spark Pools to Workspace Settings
- improved loading of Item children by parallelizing it

**v2.26.0**:
- general rework of API calls
  - authentication
  - polling
  - caching
- added Tools for LLMs and Agents
  - Download reports and semantic models as PBIP
  - List
    - Workspaces
    - Items (or specific item types)
  - generic tools to work with all API endpoints
    - LIST/GET
    - POST/PATCH/UPDATE
    - DELETE
- added `Surge Protection` under the capacities
- added `OneLake Settings` under the workspace settings
- API auto-completion provider in notebooks
  - updated API specs
  - fixed issue with GUID handling
- fixed issue with caching when things were updated/changed

**v2.25.1**:
- added hierarchical view for Upstream and Downstream relations
- added `logicalId` from API to lookups for hover-providers
- updated API specs for auto-completion in API notebooks

**v2.25.0**:
- added Upstream and Downstream relations
- potential fix for ([#85](/../../issues/85))

**v2.24.2**:
- fixed issue with `Publish via Fabric Studio` ([#83](/../../issues/83))
- fixed issue with empty filters (workspace, connections, ...)
- fixed issue if `NO_ITEM` is selected in QuickPick during publishing

**v2.24.1**:
- fixed issue with connections with an `OnePremisesGateway` where the user has no permissions on the gateway itself

**v2.24.0**:
- added caching to `GET` requests to avoid unnecessary calls
- added `Update` action to connection and gateway roles
- show folder for `ShareableCloud`, `PersonalCloud` and `OnPremisesPersonalGateway` under connections
- minor fixes

**v2.23.4**:
- fix issue with tenant info display next to the username in the toolbar

**v2.23.3**:
- updated sidebar icon

**v2.23.2**:
- fixed issue with notebook serialization ([#77](/../../issues/77))
- further improvements and hardening for serialization

**v2.23.1**:
- added `Definition` to all item types
- updated API Specs for auto-complete
- added support for new item `AzureDatabricksStorage`

**v2.23.0**:
- fixed issue with Drag&Drop of workspace roles
- update sidebar icon to make it more distinctive
- improve performance when changing item definitions from the workspace browser
- update [README](./README.md)
  - update Drag&Drop matrix
  - update Hover Provider docs
  - add Spark Notebook video

**v2.22.1**:
- fixed minor issues with `Open in Fabric Service`

**v2.22.0**:
- added support for [Connection Tests](https://learn.microsoft.com/en-us/rest/api/fabric/core/connections/test-connection?tabs=HTTP) - right-click on a connection to test it
- fixed minor issues with Connection tree view

**v2.21.0**:
- added support for [Item recovery](https://learn.microsoft.com/en-us/fabric/admin/item-recovery)
- removed `SQL Endpoint` items as dedicated items. They are now accessible via the parent item (e.g. the associated Lakehouse)
- fixed issue with error message in `Data Access Roles`

**v2.20.0**:
- added support for viewing applied tags on items in the Workspace Browser
- added support for viewing applied tags in Workspace Settings
- added drag&drop for tags
- improved display of tags in tooltip

**v2.19.0**:
- added `Open in Browser` when hovering over GUIDs
- update style of hover box

**v2.18.3**:
- update mono icons

**v2.18.2**:
- update color icons

**v2.18.1**:
- improved performance when reading/parsing `.platform` files
- added `Open` action to tooltip for local files

**v2.18.0**:
- added new command `Parse .platform Files` to scan local workspace for `.platform` files and resolve logicalIds via hover provider

**v2.17.1**:
- fixe dissue with unnecessary treeview refreshes causing API timeouts/throtteling

**v2.17.0**:
- improved GUID Hover provider to also show the workspace name and ID

**v2.16.1**:
- fixed issue with API auto completion and case sensitivity
- updated Swagger API definition

**v2.16.0**:
- fixed issues with Connections Treeview
- added drag&drop support to rebind Semantic Models to a connection by dragging them on the connection
- added new icons for differnt Connection types (ShareableCloud, OnPremisesGateway, ...)

**v2.15.0**:
- added `Find by ID` to all treeviews to search for specific IDs
- added `Copy API URL to Clipboard` to copy the full API path
- added `Copy Fabric API Headers` command to get all used API Headers as JSON

**v2.14.1**:
- added support for `EventSchemaSets` to view/update definition

**v2.14.0**:
- added `Show Definition` to all Tree items showing the repsonse of the underlying API
- reworked `Show Definition` for Generic Viewers
- update Swagger API definition for auto complete

**v2.13.0**:
-- added Fabic Spark Notebook serializer to also load `.py` files as notebooks using setting `workbench.editorAssociations` to associate `.py` files with `"fabric-spark-notebook"`
-- updated [README](./README.md)

**v2.12.3**:
- fixed issue with `Copy ConnectionString`
- fixed issue with user of guest tenants
- improved log messages when skipping items due to Treeview filters

**v2.12.2**:
- added support for `Edit Definition` for new item types (Lakehouses, CosmosDB, Snowflake, ...)
- fixed issue with multiple `.` in definition file names
- updated [README](./README.md)

**v2.12.1**:
- fixed issues with right-click menu actions for `Capacities` tree-view

**v2.12.0**:
- added new folder for `Workspace Settings`
- reworked coding instructions for agents

**v2.11.1**:
- added session caching to Hover-Provider
- fixed issue with `Edit Definition` for items with special characters in the name ([#43](/../../issues/43))

**v2.11.0**:
- added Hover-Provider to resolve Fabric GUIDs to the `DisplayName` and `Type` of the item associated with the GUID

**v2.10.1**:
- fixed issue with refreshing of tree views after a drag&drop action

**v2.10.0**:
- added update functionality to Environments, Workspace Spark Settings, Shortcuts, Job Schedules, ...
- fixed issue where Workspaces did not load correctly if Folders were used

**v2.9.5**:
- improved logging when creating new treeview-items ([#33](/../../issues/33))

**v2.9.4**:
- fixed issue with special characters in workspace and/or item names ([#33](/../../issues/33))

**v2.9.3**:
- fixed issue with load of workspace children

**v2.9.2**:
- improved logging when encountering errors while loading the treeviews ([#33](/../../issues/33))

**v2.9.1**:
- fixed issue with publishing from Fabric defintion to a new item using `Publish via Fabric Studio`
- fixed issue with `NO_ITEMS`
- added new item types for `SnowflakeDatabase` and `OperationsAgent`
- added new icons for Deployment Pipelines

**v2.9.0**:
- improve performance when loading item information like `Connections`, `Jobs`, `Schedules`, etc.
- fixed issue when cancelling Spark and API Notebook cells
- added support for definition APIs for `GraphModels`
- added `Workspaces` to Capacities Tree-view
  - added multi-select and Drag&Drop to easily move workspaces between capacities
- reworked some logging

**v2.8.1**:
- fixed issue with `%run` where it was always resolved in the workspace of the lakehouse instead of relative to the current notebook

**v2.8.0**:
- added support for `%run` when running notebooks against the Fabric Studio kernels
- fixed issue with special characters (`%20`, etc.) being encoded in item names after publishing from Fabric Studio ([#20](/../../issues/20))
- added new config `loadItemDefinitionPlatformFile` to contorl whether the `.platform` file is shown as part of the item definition
- changes to `.platform` file are now also accepted - e.g. to change the item description

**v2.7.0**:
- added `Definition` for Fabric SQL Databases
- added new actions for SQL Databases for mirroring
- reworked `Copy Properties to Clipboard` to get the most recent definition from the API

**v2.6.1**:
- minor fixes (typos, formatting, etc.)

**v2.6.0**:
- added support for Livy Sessions for `Lakehouses`, `Notebooks` and `SparkJobDefinitions`
- **PREVIEW** Notebook Kernel for Lakehouses to run `.ipynb` notebooks against a Fabric cluster
  - run code from a notebook against a Fabric Lakehouse using the [Livy API](https://learn.microsoft.com/en-us/fabric/data-engineering/api-livy-overview)
  - auto-attach to default lakehouse for notebooks opened directly from Fabric
  - re-use of previous session (in case VSCode was shut down)
  - added proper visualization for SQL result sets
  - (there is no support of `display()` via the Livy API as of now!)
- reworked the code to update the Swagger API definition

**v2.5.0**:
- added support for [Warehouse Snapshots](https://learn.microsoft.com/en-us/rest/api/fabric/warehousesnapshot/items) and [Warehouse Restore Points](https://learn.microsoft.com/en-us/rest/api/fabric/warehouse/restore-points)

**v2.4.0**:
- added `OneLake` item to browse OneLake directly from the workspace browser
- added UriHandler to open Fabric Studio in [VSCode Web](https://vscode.dev) via a link (EXPERIMENTAL)

**v2.3.1**:
- fixed issue with `Browse in OneLake` for SQL Endpoints of SQL Database and Mirrored Azure Databricks Catalog

**v2.3.0**:
- added profile name when using `Open in MSSQL Extension`
- added MSSQL and OneLake integration for addiotional items (`MirroredAzureDatabricksCatalog`, `SQLDatabase`, `MirroredWarehouse`)

**v2.2.4**:
- added better support for Fabric Warehouses
- added `Open in MSSQL Extension` to all SQL items ([MSSQL extension](https://marketplace.visualstudio.com/items?itemName=ms-mssql.mssql))
- fixed issue with URL query parameters being ignored in API notebooks

**v2.2.3**:
- fix issues with Drag&Drop across different Treeviews (e.g. Workspace -> Capacity)

**v2.2.2**:
- enabled multi-select for the Workspace Browser:
  - added support for drag-and-drop to move multiple items in bulk
  - added support to delete multiple items in bulk
- added deployment to OpenVSX

**v2.2.0**:
- update REST API definitions (Swagger)
- fixed issue with API Notebook AutoComplete for `/admin` endpoints
- improved API Notebook AutoComplete
- fixed issue when treeviews were not refreshed properly after a `Rename`

**v2.1.2**:
- added deployment via Github action

**v2.1.0**:
- added Admin Domains
- added Admin Tags
- reworked `Rename` for all Treeviews
- added Github action to automatically publish to Marketplace

**v2.0.0**:
- added Completion Provider for REST API notebooks
- added Drag&Drop support to move Items and WorkspaceFolders
- added `Rename` for Items and WorkspaceFolders
- added Swagger definition from official API documentation
- added new `-H` flag to be used with API calls to also show the response header of the initial request ([#14](/../../issues/14))
- added examples from API definitions
- improved API Notebooks to show endpoints from all methods + examples
- added Agent instructions for future coding
- updated dependent libraries
- added scripts to update Swagger definition

**v1.14.5**:
- fixed issue when deleting a folder in the workspace browser ([#13](/../../issues/13))

**v1.14.4**:
- fixed issue with `Open in Fabric Service`
- added default value for the new item in `Publish via Fabric Studio` from `.platform` file
- reworked `Sync Metadata` for SQL Endpoints to use the new, [official API](https://learn.microsoft.com/en-us/rest/api/fabric/sqlendpoint/items/refresh-sql-endpoint-metadata?tabs=HTTP)

**v1.14.3**:
- added `Edit Definition` for Mirrored Azure Databricks Catalogs
- fixed issue with Job Instances status not displaying correctly

**v1.14.2**:
- added item type to preview
- fixed issue with Mirrored Database Tables

**v1.14.1**:
- improved `Download as PBI Project` experience

**v1.14.0**:
- reworked `Publish via Fabric Stduio` from local items
- added new items to `Edit Definition`

**v1.13.3**:
- added `Edit Definition` for new Dataflows Gen2-CICD

**v1.13.2**:
- fixed issue with `Download as PowerBI Project (PBIP)` when used from [VSCode Web](https://vscode.dev)
- added progress bar for `Download as PowerBI Project (PBIP)`

**v1.13.1**:
- added `Copy Fabric API Access Token` command

**v1.13.0**:
- added `Download as PowerBI Project (PBIP)` option to semantic models and reports

**v1.12.0**:
- added new [Folders API](https://learn.microsoft.com/en-us/rest/api/fabric/core/folders) to allow browsing by folders
- added new config setting `workspaceViewGrouping` which can either be `by Folder` (default) or `by ItemType`

**v1.11.0**:
- reworked how the connection to the API is initialized
- fixed issue where `Edit Definition` and the virtual file system did not work if it was the only folder in the workspace
- added proper defaults to tree-views if no items were found.

**v1.10.2**:
- fixed issue with definitions in tree-views ([#11](/../../issues/11))
- fixed issue with tree-view hierarchy

**v1.10.1**:
- fixed issues with tree-view filters
- improved logging

**v1.10.0**:
- added the Admin treeview (read-only)

**v1.9.0**:
- added full definition directly into the workspace browser!
- fixed issue with display of email in status bar

**v1.8.2**:
- added `Definition` entry under each Fabric Item that allows `Edit Defintion` to directly open the definition
- added `MountedDataFactories`, `Graph APIs` and `Dataflows` to `Edit Definition` functionality
- fixed minor issues with publishing of `PBIR` and `TMDL` from local folder
- added support to publish from Fabric File System Provider to another workspace
- fixed issue with Graph API URL

**v1.8.1**:
- overwrite all files and folders (not only `definition` folder) as part of `Publish via Fabric Studio` except for report connection (`definition.pbir`)

**v1.8.0**:
- added new action `Publish via Fabric Studio` to publish local TMDL and PBIR definitions from the context menu

**v1.7.0**:
- added `Managed Private Endpoints` under each workspace

**v1.6.0**:
- added `Reset OneLake Cache` action on the workspace level
- added Schedules for `DataPipelines`, `Notebooks` and `SparkJobDefinitions` to Workspace Browser
- added Jobruns to `Notebooks`

**v1.5.0**:
- added new config setting `fabricStudio.showProWorkspaces` to also show Power BI workspaces that are not assigned to a capacity.
  The TMDL and PBIR editor of Fabric Studio also works on regular Pro workspaces!
- added action `Open in Fabric API Notebook` to the context menu

**v1.4.0**:
- added explicit actions for `Edit using TMDL` and `Edit using PBIR`
- added `Edit Definition` for EventStreams
- added new config setting `fabricStudio.iconStyle` to choose between `mono` and `color`
- changed the default icon style to `mono`
- reworked `Connections` treeview to include the gateways displayname
- added `Role Assignments` for connections
- added Drag&Drop for Gateway and Connection role assignments
- added Drag&Drop to assign a workspace to a capacity by dropping the workspace item on the capacity item
- addede `Delete` action for Role assignments

**v1.3.0**:
- added JSON Viewer for Item Connections
- added JSON Viewer for Item Shortcuts
- added JSON Viewer for Item DataAccessRoles

**v1.2.0**:
- added left status bar to see currently logged in user
- added user switch via left status bar and the command `FabricStudio.changeUser`

**v1.1.0**:
- added UI action to `Sync Metadata` for SQL endpoints
- added batch history for SQL endpoint operations
- reworked Generic Viewer
- added icons for job intances

**v1.0.0**:
- OFFICIAL PUBLIC RELEASE!

**v0.9.10**:
- added `Connections` tree view to browse gateways and connections
- reworked management of `itemTypes` for Fabric file system provider. They are now just optional settings.
- fixed issues `Delete` in Fabric file system provider
- reworked the way how item types for the Fabric file system provider can be configured
- minor fixes for error reporting
- added configuration setting for `publishOnSave` when configuring ItemType Formats via `fabricStudio.itemTypeFormats`
- added support for new items in the Custom File System Provider (=virtual file system)

**v0.9.9**:
- added [Workspace Role Assignments](https://learn.microsoft.com/en-us/rest/api/fabric/core/workspaces/list-workspace-role-assignments?tabs=HTTP)
- added `Run` actions for notebooks, data pipelines and Spark Jobs.
- added viewer for Workspace Spark Settings
- added button for Workspace Filter
- added Drag & Drop provider for `WorkspaceRoleAssignments`
- added `Update` and `Delete` actions for `WorkspaceRoleAssignments`
- added `Delete` action for all Workspace Items
- fixed issue with modified files in the custom file system provider
- fixed issue with [`$(_cells)`](./README.md/#notebooks) notebook variable
- fixed issue with `Open in Fabric Service` for invalid items

**v0.9.8**:
- added support for [Item Data Access Roles](https://learn.microsoft.com/en-us/rest/api/fabric/core/onelake-data-access-security/list-data-access-roles?tabs=HTTP)
- added support for [Item Connections](https://learn.microsoft.com/en-us/rest/api/fabric/core/items/list-item-connections?tabs=HTTP)
- reworked [Item Shortcuts](https://learn.microsoft.com/en-us/rest/api/fabric/core/onelake-shortcuts/list-shortcuts?tabs=HTTP)

**v0.9.7**:
- added support for [GraphQL API](https://learn.microsoft.com/en-us/fabric/data-engineering/api-graphql-overview) queries in notebooks
- improved integration with [OneLake Extension](https://marketplace.visualstudio.com/items?itemName=GerhardBrueckl.onelake-vscode)

**v0.9.6**:
- added support for [Deployment Pipelines](https://learn.microsoft.com/en-us/fabric/cicd/deployment-pipelines/intro-to-deployment-pipelines?tabs=new)
- added proper sorting for items
- minor fixes

**v0.9.5**:
- added support for Shortcuts in Lakehouses
- added support to read Environment details
- fixed issue with `Browse in OneLake`

**v0.9.4**:
- added [Fabric Notebooks](/README.md/#notebooks) to run arbitrary REST API calls against Fabric
- added [GIT integration](/README.md/#fabric-git-integration) to manage Fabric source control from within VSCode
- update icons to official Fabric icons
- many more bug fixes and minor improvements!

**v0.9.0**:
- migrated Fabric specific code from [Power BI VSCode extension](https://marketplace.visualstudio.com/items?itemName=GerhardBrueckl.powerbi-vscode)
- added Fabric Workspace Browser
  - browse all existing Fabric items
  - added `Open in Fabric` for `fabric:/` scheme
- added Fabric FileSystemProvider `fabric://<workspaceId>` to change definition of Fabric items
  - load all items with their definition
  - CRUD operations for Fabric item definitions
  - custom `FileDecorationProvider` to highlight added, changed and deleted items
  - `Publish to Fabric` in the context-menu of the Fabric Item
  - `(Re)load from Fabric` in the context-menu
- added Fabric Notebooks to run arbitrary REST API calls against Fabric
- added new config setting `fabricStudio.workspaceFilter` to define RegEx filters on workspace names
- added support for [Long Running Operation (LRO)](https://learn.microsoft.com/en-us/rest/api/fabric/articles/long-running-operation) when calling Fabric APIs from notebooks
