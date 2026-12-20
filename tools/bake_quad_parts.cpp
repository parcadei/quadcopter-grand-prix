// clang++ -std=c++20 -O3 -Wall -Wextra -Werror tools/bake_quad_parts.cpp -o ./bake_quad_parts &&
// ./bake_quad_parts
// Run from the repository root. Generates QNX-grade 16-byte packed
// CAD binary meshes with exact per-chassis hardpoint sockets covering ALL 6 slots & ALL 19 hardware options in
// src/sim/catalog.ts (1,296 flush combinations).
#include "bake_sha256.hpp"
#include <algorithm>
#include <array>
#include <cmath>
#include <compare>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <map>
#include <numbers>
#include <span>
#include <stdexcept>
#include <string>
#include <vector>

namespace {
constexpr double pi = std::numbers::pi, tau = 2 * pi;

struct V {
    double x, y, z;
    V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
    V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
    V operator*(double k) const { return {x * k, y * k, z * k}; }
};
constexpr V X{1, 0, 0}, Y{0, 1, 0}, Z{0, 0, 1}, O{};
double dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
V unit(V a) {
    double l = sqrt(dot(a, a));
    if (!(l > 1e-10))
        throw std::runtime_error("degenerate direction");
    return a * (1 / l);
}

struct Material {
    V color;
    double rough, metal, light = 0;
    int type = 0;
};

constexpr Material pearl{{.64, .71, .78}, .26, .66, 0, 5}, gunmetal{{.084, .117, .155}, .29, .76, 0, 5},
    carbon{{.027, .036, .047}, .36, .37, 0, 13}, rubber{{.013, .016, .019}, .76, .02},
    well{{.006, .009, .014}, .62, .14}, pcbGreen{{.022, .19, .095}, .42, .18, 0, 5},
    pcbDark{{.018, .048, .085}, .38, .22, 0, 5}, titanium{{.29, .34, .39}, .32, .85, 0, 9},
    alloy{{.63, .69, .74}, .2, .91, 0, 9}, copper{{.76, .23, .067}, .27, .84, 0, 9},
    anodizedBlue{{.12, .52, .88}, .24, .88, 0, 9}, anodizedRed{{.85, .14, .11}, .25, .86, 0, 9},
    anodizedGold{{.88, .62, .14}, .22, .9, 0, 9}, anodizedEmerald{{.08, .68, .44}, .24, .86, 0, 9},
    optic{{.002, .009, .019}, .10, .0, 0, 7}, signal{{.03, 1, .57}, .26, 0, 2.25, 16},
    cyanGlow{{.08, .78, 1.0}, .22, 0, 2.6}, tail{{1, .026, .007}, .25, 0, 3.2}, amber{{1, .29, .013}, .25, 0, 2.5},
    blur{{.13, .84, .75}, .4, 0, 0, 12};

struct Vertex {
    int16_t p[3];
    int8_t n[3];
    uint8_t color[3], surface[4];
    auto operator<=>(const Vertex &) const = default;
};
static_assert(sizeof(Vertex) == 16 && std::endian::native == std::endian::little);

struct Part {
    std::string name;
    V pivot;
    size_t first, indexCount, vertexStart;
};

struct ChassisSockets {
    V fc;
    V sensorTop;
    V sensorNose;
    V tail;
    V clock;
    V belly;
    std::array<V, 4> motors;
    double armScale;
};

struct Mesh {
    std::map<Vertex, uint16_t> lookup;
    std::vector<Vertex> vertices;
    std::vector<uint16_t> indices;
    std::vector<Part> parts;

    void part(std::string name, V pivot = O) {
        lookup.clear();
        parts.push_back({name, pivot, indices.size(), 0, vertices.size()});
    }
    uint16_t vertex(V p, V n, Material m) {
        auto sn = [](double x) {
            if (!(std::abs(x) <= 1.0))
                throw std::runtime_error("outside snorm: " + std::to_string(x));
            return int16_t(lround(x * 32767));
        };
        auto norm = [](double x) { return int8_t(lround(std::clamp(x, -1.0, 1.0) * 127)); };
        auto byte = [](double x) { return uint8_t(lround(std::clamp(x, 0.0, 1.0) * 255)); };
        n = unit(n);
        Vertex v{{sn(p.x), sn(p.y), sn(p.z)},
                 {norm(n.x), norm(n.y), norm(n.z)},
                 {byte(m.color.x), byte(m.color.y), byte(m.color.z)},
                 {byte(m.rough), byte(m.metal), uint8_t(std::min(255L, lround(m.light * 32))), uint8_t(m.type + 32)}};
        if (vertices.size() >= 44999)
            throw std::runtime_error("index overflow");
        auto [it, added] = lookup.try_emplace(v, uint16_t(vertices.size()));
        if (added)
            vertices.push_back(v);
        return it->second;
    }
    void triangle(uint16_t a, uint16_t b, uint16_t c, bool flip) {
        if (flip)
            std::swap(b, c);
        indices.insert(indices.end(), {a, b, c});
        parts.back().indexCount += 3;
    }
    void write(std::string name, std::ostream &meta, double scale, const ChassisSockets *sockets = nullptr) const {
        std::string file = name + ".bin";
        auto bytes = std::as_bytes(std::span(vertices)), ix = std::as_bytes(std::span(indices));
        std::vector<std::byte> blob(bytes.begin(), bytes.end());
        blob.insert(blob.end(), ix.begin(), ix.end());
        std::ofstream out;
        out.exceptions(std::ios::failbit | std::ios::badbit);
        out.open("public/qnx/" + file, std::ios::binary);
        out.write(reinterpret_cast<const char *>(blob.data()), blob.size());
        out.close();
        std::cout << name << ": " << indices.size() / 3 << " triangles, " << vertices.size() << " vertices, "
                  << blob.size() << " bytes\n";
        auto emitV = [&](V v) { meta << "[" << std::setprecision(5) << v.x << ", " << v.y << ", " << v.z << "]"; };
        meta << "  \"" << name << "\": {\n    \"file\": \"" << file << "\", \"sha256\": \"" << bake::sha256(blob)
             << "\",\n"
             << "    \"metersPerUnit\": " << std::setprecision(12) << scale << ", \"vertexCount\": " << vertices.size()
             << ", \"indexOffset\": " << bytes.size() << ", \"indexCount\": " << indices.size()
             << ", \"triangles\": " << indices.size() / 3;
        if (sockets) {
            meta << ",\n    \"sockets\": {\n"
                 << "      \"fc\": ";
            emitV(sockets->fc);
            meta << ",\n      \"sensorTop\": ";
            emitV(sockets->sensorTop);
            meta << ",\n      \"sensorNose\": ";
            emitV(sockets->sensorNose);
            meta << ",\n      \"tail\": ";
            emitV(sockets->tail);
            meta << ",\n      \"clock\": ";
            emitV(sockets->clock);
            meta << ",\n      \"belly\": ";
            emitV(sockets->belly);
            meta << ",\n      \"armScale\": " << std::setprecision(5) << sockets->armScale << ",\n      \"motors\": [";
            for (int i = 0; i < 4; i++) {
                if (i)
                    meta << ", ";
                emitV(sockets->motors[i]);
            }
            meta << "]\n    }";
        }
        meta << ",\n    \"parts\": {\n";
        for (auto &part : parts) {
            auto [x, y, z] = part.pivot;
            if (&part != &parts.front())
                meta << ",\n";
            meta << "      \"" << part.name << "\": {\"pivot\": [" << x << ", " << y << ", " << z
                 << "], \"vertexOffset\": " << part.vertexStart * sizeof(Vertex)
                 << ", \"indexOffset\": " << bytes.size() + part.first * sizeof(uint16_t)
                 << ", \"indexCount\": " << part.indexCount << ", \"triangles\": " << part.indexCount / 3 << "}";
        }
        meta << "\n    }\n  }";
    }
} mesh;

void patch(V a, V b, V c, V d, Material m, V na, V nb, V nc, V nd) {
    auto i = mesh.vertex(a, na, m), j = mesh.vertex(b, nb, m), k = mesh.vertex(c, nc, m), l = mesh.vertex(d, nd, m);
    mesh.triangle(i, j, k, dot(cross(b - a, c - a), na + nb + nc) < 0);
    mesh.triangle(i, k, l, dot(cross(c - a, d - a), na + nc + nd) < 0);
}
void face(V a, V b, V c, V d, Material m, V outside) {
    V n = unit(cross(c - a, d - b));
    if (dot(n, outside) < 0)
        n = n * (-1);
    patch(a, b, c, d, m, n, n, n, n);
}
void cap(V a, V b, V c, Material m, V n) {
    auto i = mesh.vertex(a, n, m), j = mesh.vertex(b, n, m), k = mesh.vertex(c, n, m);
    mesh.triangle(i, j, k, dot(cross(b - a, c - a), n) < 0);
}
void beam(V a, V b, V width, V depth, Material m, double taper = 1) {
    V v = b - a;
    for (double s : {-1., 1.}) {
        V w = width * s, d = depth * s;
        face(a + w - d, a + w + d, b + (w + d) * taper, b + (w - d) * taper, m, w);
        face(a - w + d, a + w + d, b + (w + d) * taper, b + (d - w) * taper, m, d);
        V p = s > 0 ? b : a;
        double k = s > 0 ? taper : 1;
        face(p - (w + d) * k, p + (w - d) * k, p + (w + d) * k, p + (d - w) * k, m, v * s);
    }
}
void box(V p, V size, Material m) {
    beam(p - Y * (size.y / 2), p + Y * (size.y / 2), X * (size.x / 2), Z * (size.z / 2), m);
}
struct Section {
    double y, w, d, r, z = 0;
};
void loft(double x, std::initializer_list<Section> sections, Material m, int steps = 3, bool closed = true) {
    auto point = [&](Section s, int i) {
        int q = i / (steps + 1);
        double a = (q + double(i % (steps + 1)) / steps) * pi * .5;
        V n{cos(a), 0, sin(a)};
        V p{x + ((q == 0 || q == 3) ? 1 : -1) * (s.w - s.r), s.y, s.z + (q < 2 ? 1 : -1) * (s.d - s.r)};
        return std::pair{p + n * s.r, n};
    };
    int count = 4 * (steps + 1);
    auto lo = *sections.begin();
    for (auto it = sections.begin() + 1; it != sections.end(); ++it) {
        Section hi = *it;
        for (int i = 0; i < count; i++) {
            int j = (i + 1) % count;
            auto [a, u] = point(lo, i);
            auto [b, v] = point(lo, j);
            V c = point(hi, j).first, d = point(hi, i).first;
            u = u - Y * (dot(u, d - a) / (hi.y - lo.y));
            v = v - Y * (dot(v, c - b) / (hi.y - lo.y));
            patch(a, b, c, d, m, u, v, v, u);
            if (closed && it == sections.begin() + 1)
                cap({x, lo.y, lo.z}, b, a, m, Y * (-1));
            if (closed && it + 1 == sections.end())
                cap({x, hi.y, hi.z}, c, d, m, Y);
        }
        lo = hi;
    }
}
struct Profile {
    double h, r;
};
void turn(V p, V axis, std::initializer_list<Profile> profile, Material m, int count = 20, bool closed = true) {
    axis = unit(axis);
    V u = unit(cross(axis, std::abs(axis.y) < .9 ? Y : X)), v = cross(axis, u);
    auto radial = [&](int i) { return u * cos(tau * i / count) + v * sin(tau * i / count); };
    auto lo = *profile.begin();
    for (auto it = profile.begin() + 1; it != profile.end(); ++it) {
        auto hi = *it;
        for (int i = 0; i < count; i++) {
            V a = radial(i), b = radial(i + 1), l = p + axis * lo.h, h = p + axis * hi.h;
            V na = a * (hi.h - lo.h) + axis * (lo.r - hi.r), nb = b * (hi.h - lo.h) + axis * (lo.r - hi.r);
            patch(l + a * lo.r, l + b * lo.r, h + b * hi.r, h + a * hi.r, m, na, nb, nb, na);
            if (closed && it == profile.begin() + 1)
                cap(l, l + a * lo.r, l + b * lo.r, m, axis * (-1));
            if (closed && it + 1 == profile.end())
                cap(h, h + a * hi.r, h + b * hi.r, m, axis);
        }
        lo = hi;
    }
}
void tube(V a, V b, double r, Material m, int n = 8, bool ends = true) {
    V d = b - a;
    turn(a, d, {{0, r}, {sqrt(dot(d, d)), r}}, m, n, ends);
}
void lens(V p, double r, int n) {
    turn(p, Z, {{0, r}, {r * .4, r}, {r * .52, r * .87}, {r * .52, r * .74}, {r * .35, r * .7}}, titanium, n, false);
    turn(p, Z, {{r * .29, r * .71}, {r * .38, r * .63}, {r * .43, r * .36}}, optic, n);
}

constexpr double motorX = .424, motorZ = .34, blade = .264;

void motor(V p, double radScale = 1.0, double heightScale = 1.0) {
    turn(p, Y,
         {{-.091 * heightScale, .028 * radScale},
          {-.067 * heightScale, .051 * radScale},
          {-.021, .064 * radScale},
          {.024, .064 * radScale}},
         carbon);
    turn(p, Y, {{-.061 * heightScale, .053 * radScale}, {-.047 * heightScale, .058 * radScale}}, signal, 20, false);
    turn(p, Y, {{.024, .071 * radScale}, {.036, .075 * radScale}, {.044, .071 * radScale}}, titanium, 20, false);
    turn(p, Y, {{.044, .063 * radScale}, {.064, .063 * radScale}}, copper, 24, false);
    turn(p, Y,
         {{.064, .071 * radScale},
          {.078, .073 * radScale},
          {.095 * heightScale, .072 * radScale},
          {.111 * heightScale, .05 * radScale},
          {.116 * heightScale, .028 * radScale}},
         gunmetal, 24);
    turn(p, Y, {{.078, .0735 * radScale}, {.083, .0735 * radScale}}, alloy, 24, false);
    for (int i = 0; i < 12; i++) {
        double a = i * tau / 12;
        V v{cos(a), 0, sin(a)}, w = cross(v, Y);
        beam(p + v * (.065 * radScale) + Y * .041, p + v * (.065 * radScale) + Y * .066 + w * .007, v * .003, w * .006,
             titanium);
    }
}

void propeller(double twist, double radiusScale = 1.0, double chordScale = 1.0) {
    turn(O, Y, {{-.019, .024}, {.006, .028}, {.017, .018}, {.021, .009}}, titanium, 16);
    turn(O, Y, {{.020, .011}, {.026, .009}}, gunmetal, 6);
    int count = radiusScale < 1 ? 3 : 2;
    for (int k = 0; k < count; k++) {
        double theta = k * tau / count;
        V radial{cos(theta), 0, sin(theta)};
        auto foil = [&](int i, int j) {
            double u = i / 12., v = j / 4.;
            double chord = (.013 + .019 * sin(pi * u) - .006 * u) * chordScale;
            double sweep = (.02 * sin(pi * u) - .017 * u) * radiusScale;
            return radial * (.018 + .245 * radiusScale * u) +
                   Y * (.004 * sin(v * pi) + twist * (v - .5) * chord * (.85 - .45 * u)) +
                   cross(radial, Y) * (sweep + (2 * v - 1) * chord);
        };
        for (int i = 0; i < 12; i++)
            for (int j = 0; j < 4; j++) {
                V a = foil(i, j), b = foil(i + 1, j), c = foil(i + 1, j + 1), d = foil(i, j + 1);
                Material m = i >= 10 && count == 3 ? anodizedGold : carbon;
                face(a, b, c, d, m, Y);
            }
    }
}

enum class ChassisKind { Rigid, Light, Heavy, Vector };

void braid(V a, V b, double r, Material m) {
    V u = unit(cross(b - a, Y)), v = cross(unit(b - a), u);
    for (double s : {-1., 1.}) {
        V last = a + u * (s * r);
        for (int i = 1; i <= 18; i++) {
            double t = i / 18., angle = t * tau * 2;
            V p = a + (b - a) * t + (u * cos(angle) + v * sin(angle)) * (s * r);
            tube(last, p, r * 1.18, m, 6, false);
            last = p;
        }
    }
}

ChassisSockets buildChassisBody(ChassisKind kind) {
    mesh.part("body");
    const bool light = kind == ChassisKind::Light, heavy = kind == ChassisKind::Heavy,
               race = kind == ChassisKind::Vector;
    const double k = heavy ? 1.29 : light ? 1. : race ? 1.07 : 1.13, mx = motorX * k, mz = motorZ * k;
    if (std::min(mx, mz) <= blade * 1.22)
        throw std::runtime_error("overlapping turbo sweeps");
    const double end = heavy   ? .36
                       : light ? .29
                       : race  ? .335
                               : .32,
                 deck = heavy   ? .105
                        : light ? .045
                        : race  ? .067
                                : .116;
    const double bottom = light ? -.068 : heavy ? -.107 : race ? -.052 : -.102;
    const double noseY = light ? .048 : deck - .045, rearY = light ? -.012 : deck - .055;
    const V fc{0, .14, 0}, top{0, deck + .012, end - .101}, nose{0, noseY, end}, rear{0, rearY, -end},
        clock{0, deck + .012, -end + .083}, belly{0, bottom, heavy ? -.154 : -.094};
    // Flat interface lands, including the vertical faces of the two bulkheads.
    box(nose - Z * .016, {.153, .055, .032}, gunmetal);
    box(rear + Z * .023, {.18, .076, .046}, titanium);
    box(top - Y * .012, {.144, .024, .126}, carbon);
    box(clock - Y * .012, {.126, .024, .11}, carbon);
    if (race)
        box(clock - Y * .045, {.104, .066, .09}, gunmetal);
    box(belly + Y * .021, {.125, .042, .102}, gunmetal);
    if (light) {
        loft(0, {{bottom, .105, .269, .044}, {-.054, .105, .269, .044}}, carbon);
        loft(0, {{.032, .072, .263, .024}, {deck, .072, .263, .024}}, carbon);
        loft(0, {{deck, .084, .116, .014}, {.124, .084, .116, .014}, {.134, .076, .108, .012}}, rubber);
        for (double s : {-1., 1.}) {
            for (double z : {-.232, -.108, .106, .228}) {
                V p{s * .061, -.054, z};
                double h = z > 0 ? .086 : .061;
                turn(p, Y, {{0, .014}, {.01, .01}, {h - .009, .01}, {h, .014}}, anodizedRed, 12);
                for (int i = 1; i < 6; i++)
                    turn(p, Y, {{i * h / 6, .011}, {i * h / 6 + .003, .012}}, anodizedGold, 10, false);
                tube(p + Y * h, p + Y * .089, .012, titanium);
            }
            box({s * .088, .091, 0}, {.008, .092, .055}, anodizedGold);
            for (int i = 0; i < 13; i++)
                box({s * .092, .049 + .0068 * i, 0}, {.002, .002, .055}, copper);
            box({s * .094, .091, 0}, {.009, .042, .064}, alloy);
            box({s * .099, .091, 0}, {.003, .031, .049}, anodizedGold);
            box({s * .048, -.012, .227}, {.012, .092, .081}, carbon);
        }
        V dir = unit(Z + Y * .34), p{0, -.031, .216};
        turn(p, dir, {{-.032, .042}, {.018, .042}, {.026, .031}, {.061, .031}}, gunmetal);
        turn(p, dir, {{.061, .027}, {.068, .023}, {.072, .012}}, optic);
        tube({0, -.048, -.264}, {0, -.142, -.353}, .007, carbon);
        tube({-.111, -.142, -.353}, {.111, -.142, -.353}, .009, rubber);
    } else if (heavy) {
        for (double y : {-.075, .084})
            loft(0, {{y, .165, .332, .06}, {y + .021, .165, .332, .06}}, carbon);
        for (double s : {-1., 1.}) {
            for (double z : {-.284, 0., .284})
                tube({s * .114, -.075, z}, {s * .114, deck, z}, .021, titanium);
            loft(s * .212,
                 {{-.093, .063, .195, .022},
                  {-.077, .081, .211, .028},
                  {.065, .081, .211, .028},
                  {.08, .065, .198, .019}},
                 rubber);
            for (double z : {-.142, .142})
                box({s * .213, -.006, z}, {.166, .18, .024}, carbon);
            braid({s * .218, .034, -.203}, {s * .09, .071, -.309}, .005, copper);
            tube({s * .145, -.06, .14}, {s * .145, -.208, .14}, .016, titanium);
            tube({s * .109, -.208, .14}, {s * .16, -.208, .14}, .033, anodizedGold, 16);
            for (double z : {.054, .24})
                turn({s * .085, -.075, z}, Y, {{-.048, .014}, {-.032, .027}, {-.016, .027}, {0, .014}}, anodizedBlue,
                     12);
        }
        box({0, -.129, .14}, {.29, .023, .211}, gunmetal);
        loft(0, {{-.301, .096, .099, .017, .14}, {-.29, .11, .111, .019, .14}, {-.142, .11, .111, .019, .14}}, well);
        for (int i = -4; i <= 4; i++)
            box({i * .021, -.217, .026}, {.011, .121, .013}, titanium);
        V p{0, -.213, .247};
        turn(p, Z, {{0, .084}, {.049, .077}, {.103, .077}, {.145, .087}}, carbon, 32);
        turn(p, Z, {{.046, .087}, {.079, .087}}, anodizedGold, 32);
        for (int i = 0; i < 32; i++) {
            V u{cos(tau * i / 32), sin(tau * i / 32), 0};
            tube(p + u * .088 + Z * .046, p + u * .088 + Z * .079, .005, anodizedGold, 6);
        }
        lens(p + Z * .139, .081, 32);
        for (double s : {-1., 1.}) {
            beam(p + Y * (s * .086) + Z * .131, p + Y * (s * .112) + Z * .242, X * .099, Y * .006, carbon, 1.62);
            beam(p + X * (s * .098) + Z * .131, p + X * (s * .156) + Z * .242, Y * .087, X * .006, gunmetal, 1.31);
        }
    } else if (race) {
        loft(0,
             {{bottom, .064, .219, .055, .029},
              {-.012, .156, .301, .123},
              {.008, .159, .312, .128},
              {.047, .114, .277, .105, .021},
              {deck, .059, .206, .05, .037}},
             carbon, 7);
        beam({0, .026, -.314}, {0, .059, .306}, X * .013, Y * .012, anodizedGold, 1.4);
        for (double s : {-1., 1.}) {
            V a{0, .009, -.307};
            for (int i = 1; i <= 24; i++) {
                double t = i / 24.;
                V b{s * .166 * sin(pi * t) * (.72 + .54 * t), .009, .614 * t - .307};
                tube(a, b, .006, cyanGlow, 8, false);
                a = b;
            }
            for (int j = 0; j < 5; j++)
                beam({s * .111, .041, j * .027}, {s * .162, .013, j * .027 - .019}, Z * .009, Y * .004, titanium);
        }
    } else {
        loft(0, {{bottom, .098, .232, .046}, {-.071, .148, .283, .055}, {.012, .174, .303, .054}}, gunmetal);
        loft(0, {{.012, .175, .304, .054}, {.036, .174, .303, .05}, {.099, .14, .282, .031}, {deck, .109, .266, .025}},
             pearl);
        for (double s : {-1., 1.}) {
            for (int i = 0; i < 9; i++)
                box({s * .16, .056, i * .022 - .118}, {.017, .028, .011}, well);
            tube({s * .107, -.035, .213}, {s * .107, -.167, .213}, .022, titanium);
            tube({s * .079, -.15, .213}, {s * .119, -.15, .213}, .034, gunmetal);
        }
        loft(0,
             {{-.211, .07, .051, .037, .218},
              {-.19, .093, .069, .037, .218},
              {-.119, .093, .069, .037, .218},
              {-.098, .065, .048, .035, .218}},
             gunmetal);
        for (double s : {-1., 1.})
            lens({s * .043, -.154, .284}, s > 0 ? .041 : .032, 24);
    }
    double base = light ? .134 : deck;
    box({0, (base + .14) / 2, 0}, {.18, .14 - base, .174}, gunmetal);
    for (double s : {-1., 1.}) {
        if (!race && !light) {
            double x = heavy ? .362 : .228, y = heavy ? -.373 : -.264;
            tube({s * x, y, -.286}, {s * x, y, .291}, heavy ? .021 : .014, carbon, 12);
            tube({s * x, y, .29}, {s * x, y + .038, .337}, heavy ? .02 : .014, titanium);
            if (heavy)
                tube({s * .268, 0, 0}, {s * x, y, 0}, .029, carbon, 16);
            else
                tube({s * mx, .012, -mz}, {s * mx, .012, mz}, .029, titanium, 16);
        }
        for (double j : {-1., 1.}) {
            V p{s * mx, .045, j * mz}, a{s * .069, light ? -.046 : .015, j * (race ? .085 : .129)};
            V w = unit(cross(p - a, Y));
            if (heavy) {
                for (double h : {-.052, .046})
                    tube(a + Y * h, p + Y * (h - .088), .032, carbon, 16);
                tube(p - Y * .094, p, .099, gunmetal, 20);
                tube(a + Y * .036, {s * .361, -.246, 0}, .014, titanium);
            } else if (race) {
                V elbow{s * .284, -.041, j * mz - .151};
                beam(a, elbow, w * .079, Y * .022, carbon, .75);
                beam(elbow, p - Y * .019, X * .062, Y * .019, carbon, .67);
                tube(a + Y * .024, elbow + Y * .02, .006, signal);
                tube(elbow + Y * .02, p, .006, signal);
                for (int i = 0; i < 14; i++) {
                    auto wing = [&](int n) {
                        double theta = (n / 14. - .5) * pi;
                        return p + V{s * .113 * cos(theta), .029, .113 * sin(theta)};
                    };
                    beam(wing(i), wing(i + 1), unit(wing(i) - p) * .006, Y * .046, gunmetal);
                    tube(wing(i) + Y * .046, wing(i + 1) + Y * .046, .005, cyanGlow);
                }
                tube(p - Y * .023, p - Y * .023 + X * (s * .113), .022, titanium);
                for (int i = 0; i < 7; i++) {
                    V b = elbow + (p - elbow) * (.1 + .074 * i);
                    box(b + Y * .022, {.083, .031, .009}, i % 2 ? copper : anodizedGold);
                }
            } else if (light) {
                beam(a, p, w * .036, Y * .012, carbon, .78);
                tube(a + Y * .015, p + Y * .015, .004, anodizedRed);
            } else {
                beam(a, p - Y * .058, w * .066, Y * .045, gunmetal, .73);
                tube(a + Y * .043, p - Y * .031, .019, pearl, 12);
                tube({s * .115, -.045, j * .159}, {s * .228, -.264, j * .182}, .015, titanium);
                tube({s * .102, -.06, j * .162}, {s * .159, -.06, j * .162}, .026, alloy);
            }
            turn(p, Y, {{-.009, .096}, {.001, .096}}, titanium, 24);
            box({s * (.052 + .06 * k), .129, j * .05 * k}, {.12 * k - .062, .022, .053}, titanium);
            V esc{s * .302 * k, .108, j * .242 * k};
            V foot{esc.x, .019, esc.z};
            tube(p - Y * .026, foot, .017, carbon);
            tube(foot, esc - Y * .015, .017, carbon);
            turn(esc, Y, {{-.028, .027}, {0, .032}}, titanium, 12);
            motor(p, heavy ? 1.055 : 1.);
        }
    }
    return {fc, top, nose, rear, clock, belly, {{{-mx, .18, -mz}, {mx, .18, -mz}, {-mx, .18, mz}, {mx, .18, mz}}}, k};
}
void buildPartsKit() {
    // --- SLOT 4: MOTORS, ESCs & PROPS ---
    for (int i = 0; i < 2; i++) {
        mesh.part(i == 0 ? "rotor_compact_cw" : "rotor_compact_ccw");
        propeller(i == 0 ? 1.0 : -1.0, 0.94, 0.95);
    }
    mesh.part("blur_compact");
    auto triBlur = blur;
    triBlur.light = 1;
    turn(O, Y, {{0, blade}, {0, .034}}, triBlur, 64, false);

    for (int i = 0; i < 2; i++) {
        mesh.part(i == 0 ? "rotor_turbo_cw" : "rotor_turbo_ccw");
        propeller(i == 0 ? 1.0 : -1.0, 1.22, 1.66);
    }
    mesh.part("blur_turbo");
    turn(O, Y, {{0, blade}, {0, .034}}, blur, 64, false);

    mesh.part("motor_turbo_collar");
    turn(O, Y,
         {{-.134, .083},
          {-.12, .099},
          {-.105, .099},
          {-.1, .086},
          {-.041, .086},
          {-.03, .094},
          {-.021, .081},
          {-.021, .065}},
         well, 32, false);
    for (double h : {-.119, -.043})
        turn(O, Y, {{h, .096}, {h + .009, .101}, {h + .013, .094}}, anodizedGold, 32, false);
    for (int i = 0; i < 20; i++) {
        V u{cos(i * tau / 20), 0, sin(i * tau / 20)};
        tube(u * .09 - Y * .107, u * .09 - Y * .042, .009, copper);
        tube(u * .095 - Y * .102, u * .095 - Y * .049, .004, amber, 6);
    }
    mesh.part("trap_direct");
    for (double s : {-1., 1.})
        for (double j : {-1., 1.}) {
            V a{s * .12, .15, j * .05}, bend{s * .19, .15, j * .124}, p{s * .302, .12, j * .242};
            for (auto [start, end] : {std::pair{a, bend}, std::pair{bend, p}}) {
                V w = unit(cross(end - start, Y));
                beam(start, end, w * .022, Y * .01, copper);
                beam(start + Y * .011, end + Y * .011, w * .01, Y * .003, amber);
            }
            tube(p - Y * .012, p + Y * .027, .034, well, 12);
            for (int i = 0; i < 4; i++)
                turn(p, Y, {{i * .009 - .007, .039}, {i * .009 - .002, .039}}, tail, 16, false);
        }
    mesh.part("brain_open");
    box({0, .005, 0}, {.171, .01, .162}, alloy);
    box({0, .011, 0}, {.149, .003, .139}, well);
    for (double s : {-1., 1.}) {
        box({s * .08, .019, 0}, {.011, .019, .162}, titanium);
        tube({s * .022, .012, -.05}, {s * .022, .082, -.05}, .007, anodizedGold);
        for (double x : {.022, .054})
            braid({s * x, .013, -.021}, {s * x, .031, .058}, .004, copper);
    }
    tube({0, .012, -.05}, {0, .019, -.05}, .009, Material{{1, .29, .01}, .4, 0, .65});
    mesh.part("brain_p");
    box({0, .009, 0}, {.172, .018, .156}, pcbGreen);
    for (double s : {-1., 1.}) {
        V p{s * .042, .018, -.009};
        turn(p, Y, {{0, .038}, {.013, .038}, {.017, .033}}, well);
        turn(p, Y, {{.017, .032}, {.048, .032}, {.054, .026}}, anodizedGold, 16);
        box(p + Y * .055, {.008, .004, .043}, well);
        for (int i = 0; i < 6; i++)
            box({s * (.014 + i * .012), .022, -.061}, {.008, .008, .016}, titanium);
    }
    box({0, .023, .054}, {.123, .01, .012}, amber);
    mesh.part("brain_pi");
    for (double s : {-1., 1.})
        for (double j : {-1., 1.})
            turn({s * .065, 0, j * .058}, Y, {{0, .011}, {.009, .018}, {.018, .018}, {.028, .011}},
                 Material{{1, .164, .009}, .65, .05}, 12);
    loft(0, {{.028, .091, .081, .014}, {.044, .091, .081, .014}}, pcbDark);
    loft(0, {{.044, .075, .065, .012}, {.054, .089, .079, .018}, {.084, .089, .079, .018}, {.093, .078, .068, .014}},
         gunmetal);
    for (int i = -4; i <= 4; i++)
        loft(.015 * i, {{.093, .005, .052, .004}, {.107, .005, .043, .003}}, titanium, 1);
    for (double s : {-1., 1.})
        box({0, .073, s * .079}, {.123, .011, .005}, s > 0 ? cyanGlow : signal);
    mesh.part("brain_twodof");
    box({0, .009, 0}, {.182, .018, .164}, pcbDark);
    for (double s : {-1., 1.}) {
        loft(s * .051, {{.018, .038, .078, .011}, {.071, .038, .078, .011}, {.082, .032, .069, .009}}, anodizedGold);
        for (int i = -4; i <= 4; i++)
            box({s * .051, .088, i * .014}, {.061, .013, .008}, anodizedGold);
        box({s * .051, .098, 0}, {.013, .007, .129}, s > 0 ? anodizedEmerald : amber);
        box({s * .051, .102, 0}, {.009, .003, .126}, s > 0 ? signal : amber);
        braid({-.018, .06, s * .041}, {.018, .06, s * .041}, .003, alloy);
    }
    mesh.part("sensor_budget");
    for (double s : {-1., 1.})
        for (double j : {-1., 1.})
            tube({s * .034, 0, j * .03}, {s * .034, .017, j * .03}, .01, rubber);
    box({0, .022, 0}, {.094, .01, .084}, pcbDark);
    box({0, .036, 0}, {.051, .018, .049}, well);
    tube({.034, .026, 0}, {.034, .09, 0}, .003, copper);
    tube({.034, .09, 0}, {.034, .123, -.056}, .003, copper);
    mesh.part("sensor_gyro");
    loft(0, {{0, .072, .056, .026}, {.019, .094, .062, .036}, {.033, .094, .062, .036}}, titanium);
    for (double s : {-1., 1.}) {
        V p{s * .045, .033, 0};
        turn(p, Y, {{0, .041}, {.058, .041}, {.067, .035}}, alloy, 24);
        turn(p, Y, {{.035, .042}, {.044, .042}}, cyanGlow, 24, false);
        turn(p, Y, {{.067, .034}, {.077, .03}, {.08, .022}}, anodizedGold);
    }
    mesh.part("sensor_ff_top");
    turn(O, Y, {{0, .059}, {.024, .053}, {.04, .024}}, gunmetal);
    V hub{0, .292, -.107};
    tube(Y * .03, hub, .013, carbon, 12);
    tube({0, .192, -.081}, {0, .192, .134}, .009, alloy);
    tube({0, .192, .134}, {0, .192, .187}, .005, anodizedGold);
    turn(hub, Y, {{-.029, .019}, {.022, .019}, {.031, .011}}, anodizedGold);
    for (int i = 0; i < 3; i++) {
        V u{cos(i * tau / 3), 0, sin(i * tau / 3)}, p = hub + u * .096;
        tube(hub, p, .005, anodizedGold);
        turn(p, cross(u, Y),
             {{-.026, .006}, {-.018, .024}, {0, .032}, {.006, .032}, {.006, .028}, {-.015, .019}, {-.022, .004}},
             anodizedGold, 16, false);
    }
    mesh.part("sensor_ff_nose");
    for (int i = -6; i <= 6; i++) {
        double x = i * .019, z = .033 - 1.55 * x * x;
        box({x, 0, z}, {.021, .046, .027}, gunmetal);
        tube({x, 0, z + .013}, {x, 0, z + .017}, .006, cyanGlow);
        if (std::abs(i) == 5)
            lens({x, 0, z + .016}, .012, 16);
    }
    box({0, 0, .012}, {.123, .041, .024}, well);
    mesh.part("logic_safety_ring");
    tube(O, Y * (-.028), .041, titanium);
    turn(O, Y, {{-.056, .118}, {-.056, .142}, {-.049, .151}, {-.017, .151}, {-.014, .118}, {-.056, .118}}, carbon, 48,
         false);
    turn(O, Y, {{-.042, .152}, {-.032, .152}}, cyanGlow, 48, false);
    for (int i = 0; i < 4; i++) {
        V u{cos(i * pi / 2), 0, sin(i * pi / 2)}, p = u * .134 - Y * .056;
        tube(Y * (-.023), p + Y * .023, .009, titanium);
        tube(p, p - Y * .017, .016, gunmetal);
        tube(p - Y * .017, p - Y * .02, .012, cyanGlow);
    }
    mesh.part("logic_turbo");
    for (double s : {-1., 1.}) {
        V p{s * .066, 0, 0}, axis = Z * (-1);
        turn(p, axis, {{0, .032}, {.026, .059}, {.071, .058}, {.117, .04}, {.147, .054}, {.147, .044}, {.119, .032}},
             titanium, 24);
        for (double h : {.034, .059, .136})
            turn(p, axis, {{h, .057}, {h + .008, .061}, {h + .012, .057}}, anodizedGold, 24, false);
        turn(p, axis, {{.12, .033}, {.126, .034}}, amber);
    }
    mesh.part("tick_greedy");
    turn(O, Y, {{0, .054}, {.012, .054}, {.019, .044}, {.092, .044}, {.101, .037}},
         Material{{.86, .28, .03}, .27, .16});
    turn(O, Y, {{.092, .046}, {.103, .042}, {.115, .026}}, copper);
    turn(O, Y, {{.115, .024}, {.143, .024}, {.154, .014}}, amber);
    mesh.part("tick_balanced");
    loft(0, {{0, .062, .048, .017}, {.036, .062, .048, .017}, {.046, .053, .04, .014}}, alloy);
    for (double s : {-1., 1.})
        box({0, .049, s * .021}, {.087, .007, .009}, cyanGlow);
    mesh.part("tick_fine");
    box({0, .009, 0}, {.124, .018, .098}, pcbDark);
    for (double s : {-1., 1.}) {
        loft(s * .032, {{.018, .029, .046, .007}, {.057, .029, .046, .007}, {.062, .024, .04, .006}}, anodizedGold);
        turn({s * .032, .062, -.014}, Y, {{0, .017}, {.021, .017}, {.024, .006}, {.161, .006}, {.166, .004}},
             anodizedGold, 12);
    }
    box({0, .066, .022}, {.103, .008, .01}, signal);
}
} // namespace

int main() {
    std::ofstream meta;
    meta.exceptions(std::ios::failbit | std::ios::badbit);
    meta.open("public/qnx/quad_parts_meta.json");
    meta << R"({
  "version": 2, "endian": "little", "stride": 16,
  "attributes": [
    {"name":"position","offset":0,"format":"snorm16x3"},
    {"name":"normal","offset":6,"format":"snorm8x3"},
    {"name":"linearRGB","offset":9,"format":"unorm8x3"},
    {"name":"surface","offset":12,"format":"uint8x4","decode":"roughness / 255, metallic / 255, emission / 32, shaderType - 32"}
  ],
  "indices": "uint16, absolute vertex indices, CCW triangles",
  "offsets": "absolute bytes; +Y up +Z forward; modular parts local to chassis sockets",
)";
    constexpr double kScale = 0.305335257671;
    const std::pair<std::string, ChassisKind> hulls[] = {
        {"chassis_rigid", ChassisKind::Rigid},
        {"chassis_light", ChassisKind::Light},
        {"chassis_heavy", ChassisKind::Heavy},
        {"chassis_vector", ChassisKind::Vector},
    };
    for (const auto &[name, kind] : hulls) {
        mesh = Mesh{};
        ChassisSockets sockets = buildChassisBody(kind);
        mesh.write(name, meta, kScale, &sockets);
        meta << ",\n";
    }
    mesh = Mesh{};
    buildPartsKit();
    mesh.write("parts_kit", meta, kScale, nullptr);
    meta << "\n}\n";
    meta.close();
    return 0;
}
