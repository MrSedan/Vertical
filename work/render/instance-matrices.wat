(module
  (memory (export "memory") 1)

  ;; Each input record is ten f64 values. The f32 matrices follow the input.
  ;; Three.js stores the columns of Ry * Rz * scale consecutively.
  (func (export "compose") (param $count i32)
    (local $input i32) (local $output i32) (local $end i32)
    (local $w f64) (local $h f64) (local $d f64)
    (local $sy f64) (local $cy f64) (local $sz f64) (local $cz f64)

    (local.set $end (i32.mul (local.get $count) (i32.const 80)))
    (local.set $output (local.get $end))
    (block $done
      (loop $next
        (br_if $done (i32.ge_u (local.get $input) (local.get $end)))
        (local.set $w (f64.load offset=24 (local.get $input)))
        (local.set $h (f64.load offset=32 (local.get $input)))
        (local.set $d (f64.load offset=40 (local.get $input)))
        (local.set $sy (f64.load offset=48 (local.get $input)))
        (local.set $cy (f64.load offset=56 (local.get $input)))
        (local.set $sz (f64.load offset=64 (local.get $input)))
        (local.set $cz (f64.load offset=72 (local.get $input)))

        (f32.store (local.get $output)
          (f32.demote_f64 (f64.mul (f64.mul (local.get $cy) (local.get $cz)) (local.get $w))))
        (f32.store offset=4 (local.get $output) (f32.demote_f64 (f64.mul (local.get $sz) (local.get $w))))
        (f32.store offset=8 (local.get $output)
          (f32.demote_f64 (f64.neg (f64.mul (f64.mul (local.get $sy) (local.get $cz)) (local.get $w)))))
        (f32.store offset=12 (local.get $output) (f32.const 0))

        (f32.store offset=16 (local.get $output)
          (f32.demote_f64 (f64.neg (f64.mul (f64.mul (local.get $cy) (local.get $sz)) (local.get $h)))))
        (f32.store offset=20 (local.get $output) (f32.demote_f64 (f64.mul (local.get $cz) (local.get $h))))
        (f32.store offset=24 (local.get $output)
          (f32.demote_f64 (f64.mul (f64.mul (local.get $sy) (local.get $sz)) (local.get $h))))
        (f32.store offset=28 (local.get $output) (f32.const 0))

        (f32.store offset=32 (local.get $output) (f32.demote_f64 (f64.mul (local.get $sy) (local.get $d))))
        (f32.store offset=36 (local.get $output) (f32.const 0))
        (f32.store offset=40 (local.get $output) (f32.demote_f64 (f64.mul (local.get $cy) (local.get $d))))
        (f32.store offset=44 (local.get $output) (f32.const 0))

        (f32.store offset=48 (local.get $output) (f32.demote_f64 (f64.load (local.get $input))))
        (f32.store offset=52 (local.get $output) (f32.demote_f64 (f64.load offset=8 (local.get $input))))
        (f32.store offset=56 (local.get $output) (f32.demote_f64 (f64.load offset=16 (local.get $input))))
        (f32.store offset=60 (local.get $output) (f32.const 1))

        (local.set $input (i32.add (local.get $input) (i32.const 80)))
        (local.set $output (i32.add (local.get $output) (i32.const 64)))
        (br $next)))))
