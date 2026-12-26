# Lantern club templates

This invented exercise creates nothing until you run a command.

1. Read [Templates](<../docs/Optional plugins.md#templates>) and enable the plugin
   in **Settings → Plugins**.
2. Create the note `templates/Club evening.md` in this vault with this text, and
   keep it open for a moment so that the plugin learns it:

   ```markdown
   ---
   type: club-evening
   ---
   ## Club evening on {{date}}

   Next evening: {{date+7d}}
   ```

3. Create an empty note, type a word in it, and run the **Templates: insert**
   command for the template from the command palette. The dates are filled in and
   your word stays.
4. Create `templates/snippets.md` with the heading `## Thanks` and a line of text
   below it. Type `;;thanks` in a note and run **Templates: expand snippet
   shortcuts in the current note**.

Disabling the plugin leaves every note as it is.

[Plugin examples](README.md) | [Optional plugins](<../docs/Optional plugins.md>)
