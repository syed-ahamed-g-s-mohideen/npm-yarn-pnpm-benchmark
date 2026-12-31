# Why npm is slow on the Windows runner

On the Windows runner, npm needs 42 seconds to install the React app from a filled cache. Yarn needs 6 seconds for the
same files. On Ubuntu there is no such gap. This page is about where the time goes.

## The answer

npm writes small files through a memory map, and on the system drive of the runner that is about six times as slow as
writing them in the ordinary way. With the memory map switched off, the install takes 9.7 seconds in place of 41.3.

## What could it be?

Four ideas, each tried on its own, in turns on one machine, five runs each
([run](https://github.com/syed-ahamed-g-s-mohideen/npm-yarn-pnpm-benchmark/actions/runs/52958622001), 31 December 2026):

| React app, filled cache and lockfile    | Median | Each run, in seconds         |
| --------------------------------------- | -----: | ---------------------------- |
| npm                                     | 41.3 s | 56.4, 41.5, 41.3, 40.5, 41.0 |
| npm, files written without a memory map |  9.7 s | 9.6, 9.9, 9.7, 9.7, 10.0     |
| npm, 16 threads for files in place of 4 | 38.8 s | 38.5, 38.8, 72.4, 38.4, 39.4 |
| npm, project and cache on drive D:      |  6.9 s | 6.9, 6.9, 8.8, 6.9, 6.9      |
| Yarn (node-modules)                     |  6.7 s | 6.7, 6.8, 7.1, 6.6, 6.5      |

- **The virus scanner: no.** Real-time protection is off on the runner, and both drives are excluded.
- **Too few threads: no.** Four times as many change next to nothing.
- **The memory map: yes.** It explains most of the gap.
- **The drive: yes, together with the memory map.** On the second drive npm is as fast as Yarn.

## Without any package manager

2,000 files of 4 kB, written one after the other to the system drive:

| Written                                  | Median | Each run, in seconds    |
| ---------------------------------------- | -----: | ----------------------- |
| through a memory map (`UV_FS_O_FILEMAP`) |  7.3 s | 7.9, 7.3, 7.1, 7.4, 7.2 |
| in the ordinary way                      |  1.2 s | 1.7, 1.0, 1.2, 1.5, 1.1 |

## Why the memory map is slow here

- npm unpacks packages with the library [tar](https://github.com/isaacs/node-tar). On Windows it opens every file
  smaller than 512 kB with the flag `UV_FS_O_FILEMAP`. A comment in its code says that this can be a big boost for many
  small files.
- For a file with that flag, Node's library libuv copies the data into the map and then calls `FlushViewOfFile`
  ([source](https://github.com/libuv/libuv/blob/v1.x/src/win/fs.c)), which starts writing it to the disk at once. An
  ordinary write goes to the cache of Windows, which writes it to the disk later.
- So the cost of the disk is paid for each file. That fits what was measured: it hurts on the system drive and hardly
  shows on the second one. That the system drive is slower at such writes is my reading of the numbers, not something
  that was measured on its own.

## What to do with it

- In a workflow on a Windows runner, put the project and npm's cache on drive `D:`, when the runner has one.
- On your own computer the gap may be much smaller or not there at all. It depends on the disk.
- The benchmark keeps measuring npm as it is, on the system drive, because that is what people get.

## Limits

One project, one kind of runner, one day, npm 12.2.3 with tar 7.5.22 on Node 24. Run it again with the workflow "Why npm
is slow on Windows", or on a Windows computer:

```sh
npm run bench:setup
node bench/why/npm-on-windows.js --set react-app --runs 5
```
