import Darwin
import Foundation

func processIdentity() throws {
    guard CommandLine.arguments.count == 2,
          let pid = Int32(CommandLine.arguments[1]), pid > 0 else {
        throw NSError(domain: "BKBProcess", code: 1)
    }
    var info = proc_bsdinfo()
    let size = Int32(MemoryLayout<proc_bsdinfo>.size)
    guard proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info, size) == size,
          info.pbi_pid == UInt32(pid), info.pbi_uid == getuid() else {
        throw NSError(domain: "BKBProcess", code: 2)
    }
    var path = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
    guard proc_pidpath(pid, &path, UInt32(path.count)) > 0 else {
        throw NSError(domain: "BKBProcess", code: 3)
    }
    let executable = String(decoding: path.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self)
    let identity: [String: Any] = [
        "pid": pid, "uid": info.pbi_uid,
        "startSeconds": info.pbi_start_tvsec,
        "startMicroseconds": info.pbi_start_tvusec,
        "executable": executable,
    ]
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: identity))
}

do {
    try processIdentity()
} catch {
    FileHandle.standardError.write(Data("Cannot inspect the selected user-owned process.\n".utf8))
    exit(1)
}
