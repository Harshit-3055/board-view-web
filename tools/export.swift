// Exports the iPhone app's data and its answers to thousands of test circuits.
// Compiled together with the app's own Swift files. See tools/sync-from-app.sh.
import CoreGraphics
import Foundation

func write(_ value: Any, _ path: String, pretty: Bool = false) throws {
    let options: JSONSerialization.WritingOptions = pretty ? [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes] : [.sortedKeys, .withoutEscapingSlashes]
    try JSONSerialization.data(withJSONObject: value, options: options).write(to: URL(fileURLWithPath: path))
}
func sorted(_ pins: Set<String>) -> [String] { pins.sorted { $0.localizedStandardCompare($1) == .orderedAscending } }

/// Repeatable choices, so the same circuits come out every time.
struct Dice { var state: UInt64 = 7; mutating func roll(_ n: Int) -> Int { state = state &* 6364136223846793005 &+ 1442695040888963407; return Int((state >> 33) % UInt64(n)) } }

@main enum Export {
    static func main() throws {
        let app = CommandLine.arguments[1], web = CommandLine.arguments[2]
        let boards = try JSONDecoder().decode([Board].self, from: Data(contentsOf: URL(fileURLWithPath: app + "/Boards.json")))
        let projects = try JSONDecoder().decode([Project].self, from: Data(contentsOf: URL(fileURLWithPath: app + "/Projects.json")))
        let labels = try JSONDecoder().decode([String].self, from: Data(contentsOf: URL(fileURLWithPath: app + "/class_names.json")))
        let catalog = Catalog(profiles: boards, modelLabels: labels)

        // Pins of every supported controller
        var controllers = [String: Any]()
        for id in Controller.ids {
            let c = Controller.find(id)!, hidden = Dictionary(uniqueKeysWithValues: Mirror(reflecting: c).children.map { ($0.label!, $0.value) })
            controllers[id] = ["name": c.name, "logic": c.logic, "digital": sorted(c.digital), "analog": sorted(c.analog), "pwm": sorted(c.pwm), "inputOnly": sorted(c.inputOnly),
                               "avoid": c.avoid, "sda": c.sda, "scl": c.scl, "sck": c.sck, "mosi": c.mosi, "miso": c.miso, "language": c.language.rawValue, "movesBuses": c.movesBuses,
                               "analogWithoutWiFi": sorted(c.analogWithoutWiFi), "light": c.light ?? "", "hasVIN": hidden["hasVIN"] as! Bool, "prefix": hidden["prefix"] as! String,
                               "extra": hidden["extra"] as! [String: String], "codeAliases": (hidden["codeAliases"] as! [String: Set<String>]).mapValues { $0.sorted() }] as [String: Any]
        }
        try write(["ids": Controller.ids, "raspberryPis": Controller.raspberryPis, "boards": controllers], web + "/data/controllers.json", pretty: true)

        // Electrical limits of the modules
        try write(ModuleRule.all.mapValues { r in
            ["supply": r.supply.map { [$0.lowerBound, $0.upperBound] } as Any? ?? NSNull(), "outputs": r.outputs.sorted(), "analog": r.analog.sorted(), "pwm": r.pwm.sorted(), "gentle": r.gentle,
             "caution": r.caution as Any? ?? NSNull(), "pinPowered": r.pinPowered, "needs": r.needs, "addresses": r.addresses, "hasGround": r.hasGround] as [String: Any]
        }, web + "/data/rules.json", pretty: true)

        // Pin positions, header maps and what each pin does
        var layouts = [String: Any](), headers = [String: Any](), roles = [String: Any]()
        for board in boards {
            if let l = PinLayout.find(board.id) {
                layouts[board.id] = ["version": l.version, "width": l.size.width, "height": l.size.height, "overhang": [l.overhang.left, l.overhang.right, l.overhang.top, l.overhang.bottom], "words": l.words,
                                     "pins": l.pins.map { ["name": $0.name, "x": (Double($0.x) * 1e5).rounded() / 1e5, "y": (Double($0.y) * 1e5).rounded() / 1e5, "label": "\($0.label)", "kind": "\($0.kind)"] as [String: Any] }]
                roles[board.id] = Dictionary(l.pins.map { ($0.name, PinRoles.describe($0.name, on: board.id)) }, uniquingKeysWith: { a, _ in a })
            }
            if let h = HeaderMap(board: board) {
                headers[board.id] = ["title": h.title, "orientation": h.orientation, "source": h.source, "note": h.note,
                                     "rows": h.rows.enumerated().map { [$0.element.0, h.number($0.offset, left: true), $0.element.1, h.number($0.offset, left: false)] as [Any] }]
            }
        }
        try write(layouts, web + "/data/layouts.json"); try write(headers, web + "/data/headers.json"); try write(roles, web + "/data/pin-roles.json")

        // Circuits with random mistakes, and what the app says about each
        var dice = Dice(), circuits = [[String: Any]]()
        let modules = ["ssd1306", "mpu6050", "bme280", "lcd", "hc-sr04", "relay", "nrf24l01", "gas-sensor", "bluetooth", "stepper-motor", "dc-motor", "led", "keypad", "gsm", "potentiometer", "push-button", "servo"]
        let names = ["LED", "Water pump", "Fan", "LED strip", "Red LED with built-in resistor", "Motor driver board", "Cooling fan module"]
        let pins = ["D2", "D3", "D9", "D13", "A0", "A4", "A5", "D42", "GPIO4", "GPIO17", "GPIO21", "GPIO22", "GPIO34", "GPIO2", "GP4", "GP15", "GP26", "5V", "3.3V", "GND", "VIN", "SDA", "SCL", "Pin 11", "7"]
        func apply(_ project: Project, _ ops: [[Any]]) -> Project {
            var controller = project.controllerPart!.board!, parts = project.parts, wires = project.wires, code = project.code
            for op in ops {
                let n = op.count > 1 ? op[1] as? Int ?? 0 : 0
                switch op[0] as! String {
                case "drop": if !wires.isEmpty { wires.remove(at: n % wires.count) }
                case "move": if !wires.isEmpty { let i = n % wires.count, w = wires[i]; wires[i] = .init(part: w.part, pin: w.pin, to: w.to, toPin: op[2] as! String) }
                case "label": if !wires.isEmpty { let i = n % wires.count, w = wires[i]; wires[i] = .init(part: w.part, pin: op[2] as! String, to: w.to, toPin: w.toPin) }
                case "ghost": wires.append(.init(part: "ghost", pin: "OUT", to: "board", toPin: "D3"))
                case "board": controller = op[1] as! String
                case "code": code = code.replacingOccurrences(of: op[1] as! String, with: op[2] as! String)
                case "nocode": code = ""
                case "add":
                    let ref = "extra\(parts.count)", id = op[1] as! String
                    parts.append(.init(ref: ref, board: id.isEmpty ? nil : id, name: op[2] as! String, quantity: 1, note: nil))
                    for pair in op[3] as! [[String]] { wires.append(.init(part: ref, pin: pair[0], to: "board", toPin: pair[1])) }
                default: fatalError()
                }
            }
            parts = parts.map { $0.ref == project.controller ? .init(ref: $0.ref, board: controller, name: $0.name, quantity: 1, note: $0.note) : $0 }
            return Project(id: project.id, title: project.title, summary: "", level: .beginner, minutes: 1, controller: project.controller, alternatives: nil, parts: parts, wires: wires, steps: ["a"], libraries: project.libraries, code: code)
        }
        let edits: [[String]] = [["9", "7"], ["DHT dht(2", "DHT dht(3"], ["#include <DHT.h>", "#include <DHT.h>\n#include <WiFi.h>"], ["0x3C", "0x3D"], ["setup() {", "setup() { Wire.begin(17, 16);"], ["= 2", "= 12"], ["17", "18"], ["Pin(15", "Pin(16"], ["analogRead(LIGHT)", "analogRead(4)"], ["// ", "/* note */ // "]]
        for project in projects { circuits.append(["project": project.id, "ops": [[Any]]()]) }
        for _ in 0..<3200 {
            let project = projects[dice.roll(projects.count)]
            var ops = [[Any]]()
            for _ in 0...dice.roll(4) {
                switch dice.roll(10) {
                case 0, 1: ops.append(["drop", dice.roll(40)])
                case 2, 3: ops.append(["move", dice.roll(40), pins[dice.roll(pins.count)]])
                case 4: ops.append(["label", dice.roll(40), ["OUT", "VCC", "GND", "SDA", "Signal", "AO", "+", "Leg 2", "RXD"][dice.roll(9)]])
                case 5: ops.append(["board", Controller.ids[dice.roll(Controller.ids.count)]])
                case 6: let e = edits[dice.roll(edits.count)]; ops.append(["code", e[0], e[1]])
                case 7:
                    let id = modules[dice.roll(modules.count)], known = catalog[id]!.pinLabels.values.sorted()
                    ops.append(["add", id, catalog[id]!.name, (0...dice.roll(4)).map { _ in [known[dice.roll(known.count)], pins[dice.roll(pins.count)]] }])
                case 8: let name = names[dice.roll(names.count)]; ops.append(["add", "", name, [["+", pins[dice.roll(pins.count)]], ["Cathode", "GND"]]])
                default: ops.append([["nocode"], ["ghost"], ["board", "jetson-nano"]][dice.roll(3)] as [Any])
                }
            }
            circuits.append(["project": project.id, "ops": ops])
        }
        let byID = Dictionary(uniqueKeysWithValues: projects.map { ($0.id, $0) })
        circuits = circuits.map { circuit in
            let changed = apply(byID[circuit["project"] as! String]!, circuit["ops"] as! [[Any]]), result = WiringCheck(changed, catalog: catalog)
            var row = circuit
            row["supported"] = result.isSupported
            row["issues"] = result.issues.map { [$0.level == .stop ? "stop" : "caution", $0.text, $0.wire ?? -1] as [Any] }
            return row
        }

        // Other answers the website has to match
        func simulation(_ p: Project) -> Any {
            guard let s = Simulation(p) else { return NSNull() }
            return ["page": s.page.absoluteString, "diagram": try! JSONSerialization.jsonObject(with: Data(s.diagram.utf8)), "code": s.code, "libraries": s.libraries, "notes": s.notes] as [String: Any]
        }
        let kits: [[String: Int]] = [[:], ["arduino-uno": 1], ["arduino-nano": 1, "servo": 2, "jumper-wires": 1], ["rpi-zero-w": 1, "led": 1, "resistor": 1, "breadboard": 1, "jumper-wires": 1], ["pico": 1, "push-button": 1, "dht11": 1]]
        let printed = ["ESP32-WROOM-32", "Arduino UNO R3", "Raspberry Pi 4 Model B Rev 1.1", "Uno WiFi Shield", "Uno R4", "Arduino", "STM", "IO0", "RFID-RC522", "D1 min1", "ÜNO", "DUE", "OO MEGA", "AT UNO", "ZERO CARBON FOOTPRINT", "ANALOG IN", "Raspberry Pi Pico WH ©2022", "PICO", "Pico", "HC-05", "L298N", "MICRO", "MADE IN ITALY", "ESP8266MOD", "co UNO", "NANO", "FCC ID:2ABCB-PICOW"]
        let queries = ["arduino 328p", "bosch i²c", "hc sr04", "esp32", "wifi", "temperature", "3.3 v", "motor", "display", "zzz", "led"]
        let answers: [String: Any] = [
            "circuits": circuits,
            "simulations": Dictionary(uniqueKeysWithValues: projects.map { ($0.id, simulation($0)) }),
            "missing": projects.map { p in kits.map { p.missing(from: $0).map { [$0.id, $0.count] as [Any] } } }, "kits": kits,
            "printed": printed.map { [$0, catalog.readMark($0)?.id ?? "", catalog.readBadge($0)?.id ?? ""] },
            "search": queries.map { q in [q, boards.filter { $0.matches(q) }.map(\.id)] as [Any] },
            "ideas": ["line following robot", "I want to build a line follower", "plant watering", "raspberry pi", "game with a button", "temperature on my phone"].map { q in [q, projects.filter { $0.matches(q) }.map(\.id)] as [Any] },
            "spoken": projects.flatMap { ($0.wireInstructions + $0.stepInstructions).map(\.text) }.map { [$0, Speech.spoken($0)] },
            "checks": Dictionary(uniqueKeysWithValues: projects.map { p in (p.id, p.commonChecks(loose: Array(p.wires.prefix(2)), catalog: catalog).map { [$0.title, $0.action, $0.result] }) }),
            "basics": ["Red LED", "LEDs", "10k resistor", "Mini breadboard", "Male jumper wires", "DC motor", "9 V battery", "Push button", "LED strip", "Stepper motor", "Motor driver board", "Battery charger", "Cardboard box", "Handled cup", "Potentiometer", "Hook-up wire", "Vibration motor", "Water pump"].map { [$0, Project.Part(ref: "x", board: nil, name: $0, quantity: 1, note: nil).basic ?? ""] },
            "pins": Dictionary(uniqueKeysWithValues: Controller.ids.map { id in (id, ["7", "D7", "~D7", "pin 7", "SDA", "3V3", "D14", "GND 2", "GPIO21", "IO21", "21", "VP", "GP15", "A0", "VBUS", "VSYS", "Pin 11", "ICSP", "SCK", "BCM17", "G5", "TX"].map { [$0, Controller.find(id)!.pin($0) ?? ""] }) }),
            "pinLabels": Dictionary(uniqueKeysWithValues: boards.filter { $0.pins != nil }.map { ($0.id, $0.pinLabels) }),
        ]
        try write(answers, web + "/tests/fixtures/app-answers.json")
        let failing = circuits.filter { !($0["issues"] as! [[Any]]).isEmpty }.count
        print("\(circuits.count) circuits, \(failing) with problems, \(Set(circuits.flatMap { ($0["issues"] as! [[Any]]).map { $0[1] as! String } }).count) different messages")
    }
}
