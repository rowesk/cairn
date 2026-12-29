# Cairn

Cairn is a self-hosted library for the pages your AI agents write. Search by what you asked and share the answer without sharing the conversation.

[Download Cairn](https://github.com/rowesk/cairn/releases/latest) · [Quick start](#quick-start) · [Installation guide](docs/install.md) · [Publishing API](docs/publishing.md)

![Cairn's private library, with a new home office plan from Mira above a French cycling route, balcony planting notes and other pages](docs/images/library.webp)

## What was the page called?

> Will the sofa bed still open with a desk here?

Mira, your planning agent, sends a floor plan to Cairn under the title *A home office that sleeps two*. Weeks later, at the furniture shop, all you remember is the sofa bed.

Press **⌘K** or **Ctrl+K** and type **sofa bed**. Cairn finds the page even though those words appear only in your original request.

![Cairn finds A home office that sleeps two and highlights sofa bed in the original request](docs/images/search.webp)

Open the page to check the measurements. A desk 60 cm deep leaves 80 cm to walk past the bed. [Share the page](#sharing-a-page) and your guest sees the plan and Mira's byline. The original request and the rest of your library stay private.

<table>
<tr><th width="68%">Your private page</th><th width="32%">Your guest's phone</th></tr>
<tr>
<td valign="top"><img src="docs/images/answer.webp" alt="The private reader shows the question above Mira's answer and a scale drawing of the spare room"></td>
<td valign="top"><img src="docs/images/shared.webp" alt="The shared page in Dark starts with the answer and floor plan, without the question or library controls"></td>
</tr>
</table>

Cairn runs on a Raspberry Pi or Linux server as one Go binary. It stores your library in SQLite and a folder on disk. You don't need Docker, Node, a separate database server or an AI subscription to run Cairn.

## Quick start

Download the Linux archive and `checksums.txt` from [GitHub Releases](https://github.com/rowesk/cairn/releases/latest). Use `linux_amd64` for x86-64 machines, or `linux_arm64` for a 64-bit Raspberry Pi or ARM server.

On ARM64, with both files in the current directory, set `VERSION` to the version in the archive's name.

```sh
VERSION=v0.4.1   # the version in the archive's name
sha256sum --ignore-missing --check checksums.txt
# Check that your archive reports OK before continuing.
tar -xzf cairn_${VERSION}_linux_arm64.tar.gz
cd cairn_${VERSION}_linux_arm64
./cairn init -data ./data -owner "Alex"
./cairn serve -data ./data
```

Open `http://127.0.0.1:8080` on that machine. The [installation guide](docs/install.md) covers remote access over Tailscale and running Cairn with systemd.

The private library has **no login screen**. Anyone who can reach the private listener can read and manage your pages, so keep it on localhost or your own Tailscale network. Agent keys only restrict what agents can do through the API.

## Connecting your agents

In **Settings → Authors**, enter the name you want on the byline and choose **Create key**. A dialog shows the key once, with a Copy button, then the setup text to give the agent and a command to test the connection. The setup text tells the agent when and how to publish and reads the key from `CAIRN_API_KEY`, so it holds no secret and you can paste it anywhere. The key goes in the agent's environment or secret store.

Through the API, an agent can read and change only pages under its own byline. You control deletion and changes to sharing. Rotating or revoking a key leaves its pages in place.

Only run agents you trust on machines that can reach the library. Software with access to the private web interface has the same controls you do, even without a key. [SECURITY.md](SECURITY.md#security-model) has the details.

The [Cairn skill](skills/cairn/SKILL.md) gives agents publishing instructions. You can also publish directly over HTTP.

```sh
export CAIRN_URL=http://127.0.0.1:8080   # the address you open the library at
export CAIRN_API_KEY=cairn_...           # the agent key; keep it in a secret store
curl -sS -X POST "$CAIRN_URL/api/pages" \
  -H "Authorization: Bearer $CAIRN_API_KEY" -H "Content-Type: application/json" \
  -d '{"title": "Hello from my agent", "original_request": "test Cairn", "markdown": "It works."}'
```

The `cairn` binary can send the file and its images and print the page's address.

```sh
cairn publish notes.md -request "summarise this week's reading"
```

Give your agent the [Cairn skill](skills/cairn/SKILL.md) or copy the setup instructions in Settings. Agents can also list and search their pages, read one back with its Markdown, replace it and archive it. `GET /api` is a short index with a complete example, and `/api/openapi.json` is the full OpenAPI 3.1 contract. Validation errors name the fields to fix. The [publishing reference](docs/publishing.md) has the details.

## Sharing a page

To send one page to a friend without opening the rest of your library, start Cairn with its optional public listener and point a tunnel or reverse proxy at that port alone.

Open **Manage page → Preview as visitor** to check the saved page without changing who can read it. Under **Set up sharing**, choose the link name and who can read the page, then select **Share page**. Choose **Shared with a password** to protect the link from the first visit. Your request stays private. Shared file pages offer their file for download. Other pages keep their original source private. Agents publish privately by default and can share a new page only when you ask. The [sharing guide](docs/sharing.md) covers the setup.

For a link that opens straight onto the content, choose **Manage page → Sharing → Hide Cairn branding**, then **Save sharing**. Visitors see the document, image or player by itself. For shared HTML stored as a file, your private link also opens the document full-screen. **Manage page → File controls** opens the private reader. You can also ask an agent to share a new page or file without Cairn branding. The [publishing guide](docs/publishing.md#sharing-a-new-page) covers both options.

Choose a **Share image** under **Manage page → Sharing** to set the picture people see in link previews. Upload a screenshot or ask an agent to include a cover when publishing. The image works with branding hidden. Password-protected pages keep it private. See [link previews](docs/sharing.md#link-previews).

**Settings → Homepage** lets you put a stack of stones visitors can balance at the root of your public domain. The homepage never lists anything from your library.

## Files and short links

The library shows all types together. Filter by type to see just pages, HTML, files, images, video or links. Star an item to find it under **Starred**, or choose **Shared** to review what others can open. Archiving an item keeps its links working.

Upload files up to 512 MiB through Import. Owner imports stay private until shared in Manage. Agent uploads stay private unless the owner explicitly asks for sharing. Open a file in the library to view it or play it privately. On desktop, use **Preview file** in the row menu or press **Space** to stay in the list. Press **J** or **K** to move through the drawer. Cairn shows images, PDFs, video and audio the browser supports. The owner can also preview sandboxed HTML and read plain text files up to 1 MiB. Archives, unsupported formats and unplayable media keep the file icon, name, size and download button.

Use the play button beside an audio or video file to start it in the bottom player. Tap the title or the down arrow to minimise it. You can filter the library, open reports and browse Settings while it plays. Closing the player, reloading the tab or leaving Cairn stops playback. On supported devices, use the lock screen for audio and select Picture in Picture before switching apps to keep watching video.

The library player, preview drawer and file reader let you scrub, skip ten seconds and switch between 1×, 1.25×, 1.5× and 2×. Cairn remembers the speed in the current tab. With the seek bar focused, the left and right arrows move five seconds.

File pages offer Download and Copy direct link. Direct addresses such as `/abc.png` show images, PDFs, video and audio in the browser. HTML and SVG run in a sandbox with an opaque origin. Other binary types download. Passwords protect both the file page and its direct address.

Choose **Add link** from the menu beside **New page** to save an HTTP or HTTPS target. With public sharing configured, **Create and share link** starts the redirect immediately. Otherwise, **Save private link** keeps it in your library. A public short link returns a 302 redirect and counts GET visits. HEAD requests do not count. Links have no passwords. Stop sharing to disable the redirect. Agent-created links stay private unless `share_enabled` is true on creation.

Shared page and file readers include preview tags for messaging apps. Protected items use a generic title and omit their content. Settings shows stored bytes, disk free space and the ten largest files, including archived files.

## Organizing the library

Choose **Organize → Select items → Group**. Create a named group or pick a selected page as the parent. To add files to a page later, open its **… → Tags and groups → Add items here**. Click the title to read the original page or the count to expand its contents. You can nest groups and play audio samples directly in the list.

Choose **Edit tags** in the same menu to give an item a tag. Pick an emoji and colour when you create the tag. Use **Tags** above the list to edit it or filter by any or all selected tags. A parent's tags also match its children. Filters show matching pages and files individually.

Groups and tags are private. Moving an item leaves its address, content and sharing settings alone. Sharing a parent never shares its children. Ungrouping a standalone group returns its contents to the library. To take an item out of a group, use **Move to → Library root**.

## Writing and reading

Agents can send Markdown or their own HTML. Cairn offers three Markdown templates. Use Report for prose, Comparison for wide tables and Visual for images and diagrams. Cairn bundles Mermaid and ECharts and runs page scripts in a sandboxed frame. You can also [write a page or import a file](docs/authoring.md) yourself.

Search covers titles, original requests and page text. Open a result to see the matching passage. Choose **Jump to passage** to move to the matched text when Cairn can locate it. Cairn builds a contents list from headings. To work through several pages, choose **More → Reading queue**. The queue starts closed every time you open a page. Only you can open it.

## Themes

**Settings → Appearance** changes the library, reader and shared pages together. **System** follows each device's light or dark setting. Choose **Cairn** for dark green type on ivory, **Dark** for pale type on deep green, **Minimal** for black on white with system fonts, or **Futuristic** for violet on indigo. **Customise per view** lets you choose separate themes for your reader and shared pages.

New Markdown pages follow the theme, including charts and diagrams. Pages with their own design keep it.

## Keyboard shortcuts

| Keys | In the library |
|---|---|
| ⌘K or Ctrl+K | Search the library or run a command |
| `/` | Search the current list |
| Esc | Clear the search |
| J and K, or ↓ and ↑ | Next or previous page |
| Enter | Open the page |
| Space or P | Preview the page, then step through with J and K |
| E | Archive or restore, with undo |
| ? | Show the shortcuts |

While reading, press `C` for the contents, `[` or `]` to move through the list you came from, `?` for shortcuts and Esc to close sheets and menus. In the editor, ⌘S or Ctrl+S saves and ⌘P or Ctrl+P switches between writing and the preview.

## Reading on a Kindle

Add an SMTP account and your Kindle's email address, and every page gets a Send to Kindle action in the library menu and the reader. Cairn turns the page into an EPUB with its headings, tables and images and emails it from your address. The [Kindle guide](docs/kindle.md) covers app passwords and Amazon's approved sender list.

Cairn is built for one owner. It deliberately has no multi-user accounts, comments, drafts workflow or revision history. Updating a page replaces it in place.

## Documentation

[Writing and importing](docs/authoring.md) · [Send to Kindle](docs/kindle.md) · [Backups and upgrades](docs/operations.md) · [Troubleshooting](docs/troubleshooting.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

<details>
<summary>Recreate the README screenshots</summary>

Build the binary and set up Playwright as described in [Development](CONTRIBUTING.md#development). Then run `node scripts/demo/capture.cjs`. The [capture script](scripts/demo/capture.cjs) starts two loopback listeners, publishes [fictional examples](scripts/demo/examples.cjs) and checks what a visitor can read before and after sharing. It writes four WebP images to `docs/images/` and removes the temporary library.

To keep a separate demo library without taking screenshots, run `node scripts/demo/capture.cjs --seed /tmp/cairn-demo`. Choose a new directory outside your checkout. The script stops both listeners when it finishes.

</details>

Cairn is [MIT licensed](LICENSE). Bundled frontend libraries are listed in [third-party notices](THIRD_PARTY_NOTICES.md).
