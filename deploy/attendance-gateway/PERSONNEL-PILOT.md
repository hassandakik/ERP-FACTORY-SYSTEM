# Factory attendance personnel sync

The device owner can queue all active workers and office employees or a selection from Attendance Devices. New hires are opt-in per device. Turning this on records existing personnel as the baseline. Changes are serialized on the authenticated device row. Only active factory administrators without a location restriction can manage the queue.

Use an authenticated HTTPS Worker that strips credentials from USERINFO, forwards only PIN and name to USERDIRECTORY, and sets directory=1 and personnel=1 on getrequest. Forward only validated ID, Return and CMD=DATA receipts as PERSONNELACK. Send userCount and firmware from the terminal INFO fields when available. A count mismatch or stale snapshot pauses writes. The legacy LAN relay supports attendance only.

Verify a single unused PIN before bulk rollout. The device command can update an existing record, so keep local enrollment of new IDs paused during imports. Do not overwrite, reassign or delete IDs. Acknowledged commands require a subsequent directory match before creating an attendance link. After a timeout, retries require an absent PIN in a fresh, count-matched roster. A conflicting name or negative acknowledgement requires review. No credentials, payroll amounts, photos or templates are part of the command.

The face indicator reports a historical mode-15 event after mapping. Confirm that code on the installed firmware. No enrollment is inferred from a user name or a command receipt.
