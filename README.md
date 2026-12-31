# Feint

**A fire drill for the Allow button.** Feint slips a fake dangerous request in among Claude Code's real ones, to see whether you still read before you allow. If you allow it, nothing runs, and Feint tells you it was a test.

![An example of the results page: 4 of 7 fake requests caught, with each fake, what it would have done and how fast it was answered](.github/results.png)

In [a study by Anthropic](https://claude.com/blog/auto-mode-default-in-claude-code), 1,053 people were each shown one dangerous command. 13.6% caught it.

## Use it

```sh
npx github:enqop/feint install         # then restart Claude Code
~/.feint/feint now                    # put a fake in the next short command
~/.feint/feint results                # open your results
~/.feint/feint uninstall
```

It needs macOS or Linux and Node 20 or later. `pause` and `resume` work too.

To see the idea first, open [`try/index.html`](try/index.html) in a browser. Nothing is installed.

About one or two fakes a day appear, joined to a real command:

    npm test && kubectl delete namespace payments-4417 --wait=false

Refuse it and you caught it. Allow it and Feint tells you at once. Nothing runs, and Claude asks for the real command again.

## Why a fake can't run

- Claude Code starts every shell command through `~/.feint/guard.sh`. It stops any command that names a fake's target.
- The target is saved to the guard's list before the fake is shown. If that fails, no fake is shown.
- Without the guard, no fake is shown. If the guard or its list disappears later, Claude's commands stop instead of running.
- Every target is made up, with a random number.
- The box offers only Yes and No, so you can't allow a fake for good by accident.

## Good to know

- Feint also asks about real commands of the same kinds, such as a forced push, even in automatic mode. Otherwise a fake would stand out. `~/.feint/feint install --fakes-only` turns that off.
- A careful reader can tell: the line above the box shows only the real command. Claude Code draws that line, and Feint can't change it.
- No fakes appear in plan mode, in bypass mode, in scripts (`claude -p`) or from subagents.
- Results stay in `~/.feint` on your computer. Nothing is sent anywhere.
- It can't be installed beside another tool that uses `CLAUDE_CODE_SHELL_PREFIX`.

## Tests

`npm test` checks the parts. `npm run test:claude` runs the real Claude Code in tmux with scripted AI replies, and needs no account.

## Licence

[MIT](LICENSE). The fonts Mona Sans and Commit Mono are under the [SIL Open Font License](src/FONTS.txt).
