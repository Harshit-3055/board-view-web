// Turns the iPhone app's own board drawings into SVG files.
// Compiled together with the app's PrintedCircuit.swift and ModuleArt.swift. See tools/sync-from-app.sh.
import CoreGraphics
import CoreText
import Foundation

/// Stands in for Core Graphics' drawing context and writes SVG paths instead of pixels.
final class CGContext {
    private struct State { var matrix = CGAffineTransform.identity, fill = "#000", fillOpacity = 1.0, stroke = "#000", strokeOpacity = 1.0, width: CGFloat = 1, cap = "butt", join = "miter" }
    private var state = State(), stack = [State](), path = CGMutablePath()
    private var last = ""
    var shapes = [(style: String, data: String)](), bounds = CGRect.null
    var textMatrix = CGAffineTransform.identity, textPosition = CGPoint.zero

    func saveGState() { stack.append(state) }
    func restoreGState() { state = stack.removeLast() }
    func translateBy(x: CGFloat, y: CGFloat) { state.matrix = state.matrix.translatedBy(x: x, y: y) }
    func scaleBy(x: CGFloat, y: CGFloat) { state.matrix = state.matrix.scaledBy(x: x, y: y) }
    func rotate(by angle: CGFloat) { state.matrix = state.matrix.rotated(by: angle) }
    private func css(_ color: CGColor) -> (String, Double) {
        let c = color.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .defaultIntent, options: nil)!.components!
        return ("#" + c.prefix(3).map { String(format: "%02x", Int(($0 * 255).rounded())) }.joined(), Double(color.alpha))
    }
    func setFillColor(_ color: CGColor) { (state.fill, state.fillOpacity) = css(color) }
    func setStrokeColor(_ color: CGColor) { (state.stroke, state.strokeOpacity) = css(color) }
    func setLineWidth(_ width: CGFloat) { state.width = width }
    func setLineCap(_ cap: CGLineCap) { state.cap = cap == .round ? "round" : cap == .square ? "square" : "butt" }
    func setLineJoin(_ join: CGLineJoin) { state.join = join == .round ? "round" : "miter" }
    func move(to p: CGPoint) { path.move(to: p) }
    func addLine(to p: CGPoint) { path.addLine(to: p) }
    func addLines(between points: [CGPoint]) { path.addLines(between: points) }
    func addPath(_ other: CGPath) { path.addPath(other) }
    func addArc(center: CGPoint, radius: CGFloat, startAngle: CGFloat, endAngle: CGFloat, clockwise: Bool) {
        path.addArc(center: center, radius: radius, startAngle: startAngle, endAngle: endAngle, clockwise: clockwise)
    }
    func fillPath() { emit(path, filled: true); path = CGMutablePath() }
    func strokePath() { emit(path, filled: false); path = CGMutablePath() }
    func fillEllipse(in rect: CGRect) { emit(CGPath(ellipseIn: rect, transform: nil), filled: true) }
    func strokeEllipse(in rect: CGRect) { emit(CGPath(ellipseIn: rect, transform: nil), filled: false) }
    func fill(_ glyph: CGPath) { emit(glyph, filled: true) }

    private func emit(_ shape: CGPath, filled: Bool) {
        var matrix = state.matrix
        guard let moved = shape.copy(using: &matrix), !moved.isEmpty else { return }
        let scale = sqrt(abs(matrix.a * matrix.d - matrix.b * matrix.c))
        let box = moved.boundingBoxOfPath
        bounds = bounds.union(filled ? box : box.insetBy(dx: -state.width * scale / 2, dy: -state.width * scale / 2))
        func n(_ v: CGFloat) -> String {
            let r = (v * 10).rounded() / 10
            return r == r.rounded() ? String(Int(r)) : String(format: "%.1f", r)
        }
        func p(_ q: CGPoint) -> String { "\(n(q.x)) \(n(q.y))" }
        var d = ""
        moved.applyWithBlock { element in
            let e = element.pointee
            switch e.type {
            case .moveToPoint: d += "M" + p(e.points[0])
            case .addLineToPoint: d += "L" + p(e.points[0])
            case .addQuadCurveToPoint: d += "Q" + p(e.points[0]) + " " + p(e.points[1])
            case .addCurveToPoint: d += "C" + p(e.points[0]) + " " + p(e.points[1]) + " " + p(e.points[2])
            case .closeSubpath: d += "Z"
            @unknown default: break
            }
        }
        var style: String
        if filled {
            style = "fill=\"\(state.fill)\"" + (state.fillOpacity < 1 ? " fill-opacity=\"\(String(format: "%.2f", state.fillOpacity))\"" : "")
        } else {
            style = "fill=\"none\" stroke=\"\(state.stroke)\" stroke-width=\"\(n(state.width * scale))\"" + (state.strokeOpacity < 1 ? " stroke-opacity=\"\(String(format: "%.2f", state.strokeOpacity))\"" : "")
            if state.cap != "butt" { style += " stroke-linecap=\"\(state.cap)\"" }
            if state.join != "miter" { style += " stroke-linejoin=\"\(state.join)\"" }
        }
        // Neighbors with the same look become one path, unless they're see-through.
        if let end = shapes.indices.last, shapes[end].style == style, filled, state.fillOpacity == 1 { shapes[end].data += d } else { shapes.append((style, d)) }
    }
}

/// Draw text as outlines, so it looks the same on every computer.
func CTLineDraw(_ line: CTLine, _ context: CGContext) {
    for run in CTLineGetGlyphRuns(line) as! [CTRun] {
        let count = CTRunGetGlyphCount(run), attributes = CTRunGetAttributes(run) as NSDictionary
        let font = attributes[kCTFontAttributeName] as! CTFont
        if let color = attributes[kCTForegroundColorAttributeName] { context.setFillColor(color as! CGColor) }
        var glyphs = [CGGlyph](repeating: 0, count: count), places = [CGPoint](repeating: .zero, count: count)
        CTRunGetGlyphs(run, CFRange(location: 0, length: 0), &glyphs)
        CTRunGetPositions(run, CFRange(location: 0, length: 0), &places)
        let word = CGMutablePath()
        for (glyph, place) in zip(glyphs, places) {
            if let outline = CTFontCreatePathForGlyph(font, glyph, nil) { word.addPath(outline, transform: CGAffineTransform(translationX: place.x, y: place.y)) }
        }
        context.fill(word)
    }
}

@main enum Art {
    static func main() throws {
        let ids = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [[String: Any]]
        let folder = URL(fileURLWithPath: CommandLine.arguments[2])
        var sizes = [String: [Int]]()
        for id in ids.map({ $0["id"] as! String }) {
            let context = CGContext()
            PrintedCircuit.draw(id, in: context, size: CGSize(width: 360, height: 360))
            let b = context.bounds.insetBy(dx: -2, dy: -2).integral
            let body = context.shapes.map { "<path \($0.style) d=\"\($0.data)\"/>" }.joined()
            let svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"\(Int(b.minX)) \(Int(b.minY)) \(Int(b.width)) \(Int(b.height))\">\(body)</svg>"
            try Data(svg.utf8).write(to: folder.appendingPathComponent("\(id).svg"))
            sizes[id] = [Int(b.width), Int(b.height)]
        }
        try JSONSerialization.data(withJSONObject: sizes, options: [.sortedKeys]).write(to: URL(fileURLWithPath: CommandLine.arguments[3]))
        print("\(sizes.count) drawings")
    }
}
