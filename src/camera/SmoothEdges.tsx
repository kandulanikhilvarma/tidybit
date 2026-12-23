import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { FramebufferTexture, LinearFilter, ShaderMaterial, UniformsUtils, Vector2 } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

const size = new Vector2();

/**
 * Draws the scene, then softens jagged edges in the finished picture. The browser's own smoothing took
 * 10 ms of a 25 ms frame on built-in graphics.
 */
export function SmoothEdges() {
  const gl = useThree((state) => state.gl);
  const quad = useMemo(
    () => new FullScreenQuad(new ShaderMaterial({ ...FXAAShader, uniforms: UniformsUtils.clone(FXAAShader.uniforms) })),
    [],
  );

  useEffect(() => {
    // Two draws make one frame, so the counts are added up instead of starting over at each draw.
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = true;
      quad.dispose();
    };
  }, [gl, quad]);

  useFrame(({ scene, camera }) => {
    gl.info.reset();
    gl.render(scene, camera);

    const { tDiffuse, resolution } = (quad.material as ShaderMaterial).uniforms;
    gl.getDrawingBufferSize(size);
    let picture = tDiffuse!.value as FramebufferTexture | null;
    if (picture?.image.width !== size.x || picture.image.height !== size.y) {
      picture?.dispose();
      picture = new FramebufferTexture(size.x, size.y);
      // The shader softens an edge by reading between two pixels, which the default filter does not allow.
      picture.minFilter = LinearFilter;
      picture.magFilter = LinearFilter;
      tDiffuse!.value = picture;
      resolution!.value.set(1 / size.x, 1 / size.y);
    }
    gl.copyFramebufferToTexture(picture);
    quad.render(gl);
  }, 1);

  return null;
}
